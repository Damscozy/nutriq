// Package users exposes account endpoints: current user, account deletion and data export (NDPA rights).
package users

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/auth"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
	"github.com/nutriq/backend/internal/notifications/email"
	"github.com/nutriq/backend/internal/platform/ratelimit"
	"github.com/nutriq/backend/internal/preferences"
	"github.com/nutriq/backend/internal/profiles"
)

type Service struct {
	Q           *db.Queries
	Auth        *auth.Service
	Profiles    profiles.Service
	Preferences preferences.Service
}

func (s Service) Me(ctx context.Context, userID uuid.UUID) (auth.User, error) {
	u, err := s.Q.GetUserByID(ctx, userID)
	if err != nil {
		return auth.User{}, httpx.ErrUnauthenticated
	}
	return auth.ToUser(u), nil
}

// Delete permanently erases the user and every owned row (ON DELETE CASCADE). Password accounts must re-enter
// the password; accounts without one (Google-only) must type DELETE to confirm.
func (s Service) Delete(ctx context.Context, userID uuid.UUID, password, confirm string) error {
	u, err := s.Q.GetUserByID(ctx, userID)
	if err != nil {
		return httpx.ErrUnauthenticated
	}
	if u.PasswordHash != nil {
		if err := s.Auth.VerifyPassword(ctx, userID, password); err != nil {
			return err
		}
	} else if confirm != "DELETE" {
		return httpx.Validation(map[string]string{"confirm": "type DELETE to confirm"})
	}
	if err := s.Q.DeleteUser(ctx, userID); err != nil {
		return err
	}
	s.Auth.SendEmail(ctx, u.Email, email.AccountDeleted(u.FirstName))
	return nil
}

type Export struct {
	User             auth.User               `json:"user"`
	Profile          profiles.Profile        `json:"profile"`
	Preferences      preferences.Preferences `json:"preferences"`
	MealPlans        json.RawMessage         `json:"meal_plans"`
	HydrationEntries json.RawMessage         `json:"hydration_entries"`
	BodyMeasurements json.RawMessage         `json:"body_measurements"`
	Consents         json.RawMessage         `json:"consents"`
	MessagePrefs     json.RawMessage         `json:"message_preferences"`
	ProfileChanges   json.RawMessage         `json:"profile_changes"`
	Conversations    json.RawMessage         `json:"conversations"`
	Feedback         json.RawMessage         `json:"feedback"`
	RecFeedback      json.RawMessage         `json:"recommendation_feedback"`
	InferredPrefs    json.RawMessage         `json:"inferred_preferences"`
	Household        json.RawMessage         `json:"household"`
	ExportedAt       time.Time               `json:"exported_at"`
}

func (s Service) Export(ctx context.Context, userID uuid.UUID) (Export, error) {
	u, err := s.Me(ctx, userID)
	if err != nil {
		return Export{}, err
	}
	p, err := s.Profiles.Get(ctx, userID)
	if err != nil {
		return Export{}, err
	}
	pr, err := s.Preferences.Get(ctx, userID)
	if err != nil {
		return Export{}, err
	}
	raw, err := s.Q.ExportUserData(ctx, userID)
	if err != nil {
		return Export{}, err
	}
	var parts struct {
		MealPlans        json.RawMessage `json:"meal_plans"`
		HydrationEntries json.RawMessage `json:"hydration_entries"`
		BodyMeasurements json.RawMessage `json:"body_measurements"`
		Consents         json.RawMessage `json:"consents"`
		MessagePrefs     json.RawMessage `json:"message_preferences"`
		ProfileChanges   json.RawMessage `json:"profile_changes"`
		Conversations    json.RawMessage `json:"conversations"`
		Feedback         json.RawMessage `json:"feedback"`
		RecFeedback      json.RawMessage `json:"recommendation_feedback"`
		InferredPrefs    json.RawMessage `json:"inferred_preferences"`
		Household        json.RawMessage `json:"household"`
	}
	if err := json.Unmarshal(raw, &parts); err != nil {
		return Export{}, err
	}
	s.Auth.SendEmail(ctx, u.Email, email.DataExported(u.FirstName))
	return Export{User: u, Profile: p, Preferences: pr, MealPlans: parts.MealPlans, HydrationEntries: parts.HydrationEntries,
		BodyMeasurements: parts.BodyMeasurements, Consents: parts.Consents, MessagePrefs: parts.MessagePrefs, ProfileChanges: parts.ProfileChanges, Conversations: parts.Conversations,
		Feedback: parts.Feedback, RecFeedback: parts.RecFeedback, InferredPrefs: parts.InferredPrefs, Household: parts.Household, ExportedAt: time.Now().UTC()}, nil
}

type Handler struct {
	S       Service
	Limiter ratelimit.Limiter
}

func (h Handler) Routes(r chi.Router) {
	r.Get("/me", h.me)
	r.Delete("/me", h.delete)
	r.Get("/me/export", h.export)
}

func (h Handler) me(w http.ResponseWriter, r *http.Request) {
	u, err := h.S.Me(r.Context(), middleware.MustUserID(r.Context()))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, u)
}

func (h Handler) delete(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Password string `json:"password"`
		Confirm  string `json:"confirm"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if !auth.PasswordLimit(w, r, h.Limiter) {
		return
	}
	if err := h.S.Delete(r.Context(), middleware.MustUserID(r.Context()), in.Password, in.Confirm); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h Handler) export(w http.ResponseWriter, r *http.Request) {
	e, err := h.S.Export(r.Context(), middleware.MustUserID(r.Context()))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	w.Header().Set("Content-Disposition", `attachment; filename="nutriq-export.json"`)
	httpx.JSON(w, http.StatusOK, e)
}
