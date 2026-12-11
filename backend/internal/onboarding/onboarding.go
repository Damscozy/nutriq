// Package onboarding persists the step-by-step onboarding draft (for resume) and finalises it into the
// user's profile and preferences.
package onboarding

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/auth"
	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
	"github.com/nutriq/backend/internal/nutrition"
	"github.com/nutriq/backend/internal/preferences"
	"github.com/nutriq/backend/internal/profiles"
)

type State struct {
	CurrentStep int32           `json:"current_step"`
	Data        json.RawMessage `json:"data"`
	Completed   bool            `json:"completed"`
	UpdatedAt   time.Time       `json:"updated_at"`
}

// SubmissionProfile is Profile minus updated_at/language/theme (contract: OnboardingSubmission).
type SubmissionProfile struct {
	FirstName           string                    `json:"first_name"`
	DateOfBirth         *string                   `json:"date_of_birth"`
	Gender              *string                   `json:"gender"`
	CountryCode         string                    `json:"country_code"`
	HeightCm            *float64                  `json:"height_cm"`
	WeightKg            *float64                  `json:"weight_kg"`
	TargetWeightKg      *float64                  `json:"target_weight_kg"`
	UnitSystem          string                    `json:"unit_system"`
	Goal                *string                   `json:"goal"`
	DietType            *string                   `json:"diet_type"`
	DietTypeOther       *string                   `json:"diet_type_other"`
	ActivityLevel       *string                   `json:"activity_level"`
	ExerciseDaysPerWeek *int16                    `json:"exercise_days_per_week"`
	WakeTime            *string                   `json:"wake_time"`
	SleepTime           *string                   `json:"sleep_time"`
	WorkRoutine         *string                   `json:"work_routine"`
	MealFrequency       *int16                    `json:"meal_frequency"`
	MealSlots           []profiles.MealSlotConfig `json:"meal_slots"`
	BudgetAmount        *float64                  `json:"budget_amount"`
	BudgetPeriod        *string                   `json:"budget_period"`
	Currency            string                    `json:"currency"`
	Timezone            string                    `json:"timezone"`
	HydrationTargetMl   *int32                    `json:"hydration_target_ml,omitempty"`
}

type Submission struct {
	Profile     SubmissionProfile `json:"profile"`
	Preferences preferences.Input `json:"preferences"`
}

type CompleteResponse struct {
	User        auth.User               `json:"user"`
	Profile     profiles.Profile        `json:"profile"`
	Preferences preferences.Preferences `json:"preferences"`
	Targets     nutrition.Targets       `json:"targets"`
}

type Service struct {
	Q   *db.Queries
	Tx  database.TxRunner
	Now func() time.Time
}

func (s Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func (s Service) Get(ctx context.Context, userID uuid.UUID) (State, error) {
	u, err := s.Q.GetUserByID(ctx, userID)
	if err != nil {
		return State{}, err
	}
	st, err := s.Q.GetOnboardingState(ctx, userID)
	if err != nil {
		if database.IsNotFound(err) {
			return State{CurrentStep: 1, Data: json.RawMessage(`{}`), Completed: u.OnboardingCompleted, UpdatedAt: u.CreatedAt.UTC()}, nil
		}
		return State{}, err
	}
	return State{CurrentStep: st.CurrentStep, Data: st.Data, Completed: u.OnboardingCompleted, UpdatedAt: st.UpdatedAt.UTC()}, nil
}

func (s Service) Save(ctx context.Context, userID uuid.UUID, step int32, data json.RawMessage) (State, error) {
	v := httpx.NewValidator()
	v.Check(step >= 1 && step <= 9, "current_step", "must be between 1 and 9")
	var obj map[string]any
	v.Check(json.Unmarshal(data, &obj) == nil && obj != nil, "data", "must be a JSON object")
	v.Check(len(data) <= 64<<10, "data", "is too large")
	if err := v.Err(); err != nil {
		return State{}, err
	}
	st, err := s.Q.UpsertOnboardingState(ctx, db.UpsertOnboardingStateParams{UserID: userID, CurrentStep: step, Data: data})
	if err != nil {
		return State{}, err
	}
	u, err := s.Q.GetUserByID(ctx, userID)
	if err != nil {
		return State{}, err
	}
	return State{CurrentStep: st.CurrentStep, Data: st.Data, Completed: u.OnboardingCompleted, UpdatedAt: st.UpdatedAt.UTC()}, nil
}

// Complete validates the whole submission, writes profile + preferences and marks onboarding complete.
// It never generates a plan: that requires the user's explicit confirmation via /meal-plans/generate.
func (s Service) Complete(ctx context.Context, userID uuid.UUID, sub Submission) (CompleteResponse, error) {
	sp := sub.Profile
	p := profiles.Profile{
		FirstName: sp.FirstName, DateOfBirth: sp.DateOfBirth, Gender: sp.Gender, CountryCode: sp.CountryCode,
		HeightCm: sp.HeightCm, WeightKg: sp.WeightKg, TargetWeightKg: sp.TargetWeightKg, UnitSystem: sp.UnitSystem,
		Goal: sp.Goal, DietType: sp.DietType, DietTypeOther: sp.DietTypeOther, ActivityLevel: sp.ActivityLevel,
		ExerciseDaysPerWeek: sp.ExerciseDaysPerWeek, WakeTime: sp.WakeTime, SleepTime: sp.SleepTime,
		WorkRoutine: sp.WorkRoutine, MealFrequency: sp.MealFrequency, MealSlots: sp.MealSlots,
		BudgetAmount: sp.BudgetAmount, BudgetPeriod: sp.BudgetPeriod, Currency: sp.Currency, Timezone: sp.Timezone,
		HydrationTargetMl: sp.HydrationTargetMl, Language: "en-NG", Theme: "system",
	}
	if existing, err := s.Q.GetProfile(ctx, userID); err == nil {
		p.Language, p.Theme = existing.Language, existing.Theme
	}
	if p.MealSlots == nil {
		p.MealSlots = []profiles.MealSlotConfig{}
	}
	p.Normalise()
	prefs := sub.Preferences
	prefs.Normalise()

	v := httpx.NewValidator()
	p.Validate(v, "profile.", s.now())
	// Onboarding requires the facts needed for personalised targets.
	v.Check(p.Goal != nil, "profile.goal", "is required")
	v.Check(p.DietType != nil, "profile.diet_type", "is required")
	v.Check(p.HeightCm != nil, "profile.height_cm", "is required")
	v.Check(p.WeightKg != nil, "profile.weight_kg", "is required")
	v.Check(p.ActivityLevel != nil, "profile.activity_level", "is required")
	if err := preferences.Validate(ctx, s.Q, prefs, v, "preferences."); err != nil {
		return CompleteResponse{}, err
	}
	if err := v.Err(); err != nil {
		return CompleteResponse{}, err
	}

	var out CompleteResponse
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		prow, err := q.UpsertProfile(ctx, p.ToParams(userID))
		if err != nil {
			return err
		}
		pref, err := q.UpsertPreferences(ctx, prefs.Params(userID))
		if err != nil {
			return err
		}
		u, err := q.SetOnboardingCompleted(ctx, db.SetOnboardingCompletedParams{ID: userID, FirstName: p.FirstName})
		if err != nil {
			return err
		}
		out = CompleteResponse{User: auth.ToUser(u), Profile: profiles.FromRow(prow), Preferences: preferences.FromRow(pref),
			Targets: profiles.TargetsFor(prow, s.now())}
		return nil
	})
	return out, err
}

type Handler struct{ S Service }

func (h Handler) Routes(r chi.Router) {
	r.Get("/onboarding", h.get)
	r.Put("/onboarding", h.put)
	r.Post("/onboarding/complete", h.complete)
}

func (h Handler) get(w http.ResponseWriter, r *http.Request) {
	st, err := h.S.Get(r.Context(), middleware.MustUserID(r.Context()))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, st)
}

func (h Handler) put(w http.ResponseWriter, r *http.Request) {
	var in struct {
		CurrentStep int32           `json:"current_step"`
		Data        json.RawMessage `json:"data"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	st, err := h.S.Save(r.Context(), middleware.MustUserID(r.Context()), in.CurrentStep, in.Data)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, st)
}

func (h Handler) complete(w http.ResponseWriter, r *http.Request) {
	var in Submission
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	res, err := h.S.Complete(r.Context(), middleware.MustUserID(r.Context()), in)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}
