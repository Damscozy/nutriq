package tracking

import (
	"context"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

// Insight is an AI-written, non-causal reading of a progress summary.
type Insight struct {
	Summary      string    `json:"summary"`
	Observations []string  `json:"observations"`
	Disclaimer   string    `json:"disclaimer"`
	GeneratedAt  time.Time `json:"generated_at"`
}

// InsightWriter produces insights; nil means AI is not configured (503 AI_NOT_CONFIGURED).
type InsightWriter interface {
	Insights(ctx context.Context, userID uuid.UUID, summary ProgressSummary) (Insight, error)
}

type Handler struct {
	S        Service
	Insights InsightWriter
	// Gate checks subscription entitlements (subscriptions.Gate). Nil disables the checks (tests only).
	Gate interface {
		Require(ctx context.Context, uid uuid.UUID, entitlement string) error
	}
}

// Entitlements checked here (codes from subscription_entitlements).
const (
	EntInsights        = "nutrition_insights"
	EntProgressReports = "advanced_progress_reports"
)

func (h Handler) require(r *http.Request, ent string) error {
	if h.Gate == nil {
		return nil
	}
	return h.Gate.Require(r.Context(), uid(r), ent)
}

func (h Handler) Routes(r chi.Router) {
	r.Get("/hydration/day", h.hydrationDay)
	r.Post("/hydration/entries", h.addHydration)
	r.Delete("/hydration/entries/{id}", h.deleteHydration)
	r.Get("/hydration/history", h.hydrationHistory)
	r.Get("/hydration/recommendation", h.recommendation)
	r.Put("/hydration/target", h.setTarget)

	r.Post("/progress/weights", h.addWeight)
	r.Get("/progress/weights", h.weights)
	r.Delete("/progress/weights/{id}", h.deleteWeight)
	r.Get("/progress/summary", h.summary)
	r.Post("/progress/insights", h.insights)

	r.Get("/reminders/settings", h.getReminders)
	r.Put("/reminders/settings", h.putReminders)
	r.Post("/devices", h.registerDevice)
	r.Delete("/devices/{token}", h.unregisterDevice)
}

func uid(r *http.Request) uuid.UUID { return middleware.MustUserID(r.Context()) }

func respond(w http.ResponseWriter, r *http.Request, status int, v any, err error) {
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, status, v)
}

func pathID(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return uuid.Nil, false
	}
	return id, true
}

func (h Handler) hydrationDay(w http.ResponseWriter, r *http.Request) {
	v, err := h.S.HydrationDay(r.Context(), uid(r), r.URL.Query().Get("date"))
	respond(w, r, http.StatusOK, v, err)
}

func (h Handler) addHydration(w http.ResponseWriter, r *http.Request) {
	var in HydrationInput
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	v, created, err := h.S.AddHydration(r.Context(), uid(r), in)
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	respond(w, r, status, v, err)
}

func (h Handler) deleteHydration(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if err := h.S.DeleteHydration(r.Context(), uid(r), id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h Handler) hydrationHistory(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	v, err := h.S.HydrationHistory(r.Context(), uid(r), q.Get("from"), q.Get("to"))
	respond(w, r, http.StatusOK, v, err)
}

func (h Handler) recommendation(w http.ResponseWriter, r *http.Request) {
	v, err := h.S.HydrationRecommendation(r.Context(), uid(r))
	respond(w, r, http.StatusOK, v, err)
}

func (h Handler) setTarget(w http.ResponseWriter, r *http.Request) {
	var body struct {
		TargetMl int `json:"target_ml"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	v, err := h.S.SetHydrationTarget(r.Context(), uid(r), body.TargetMl)
	respond(w, r, http.StatusOK, map[string]int{"target_ml": v}, err)
}

func (h Handler) addWeight(w http.ResponseWriter, r *http.Request) {
	var in WeightInput
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	v, created, err := h.S.AddWeight(r.Context(), uid(r), in)
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	respond(w, r, status, v, err)
}

func (h Handler) weights(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	v, err := h.S.Weights(r.Context(), uid(r), q.Get("from"), q.Get("to"))
	respond(w, r, http.StatusOK, v, err)
}

func (h Handler) deleteWeight(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if err := h.S.DeleteWeight(r.Context(), uid(r), id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h Handler) summary(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	if q.Get("period") == "month" {
		if err := h.require(r, EntProgressReports); err != nil {
			httpx.Fail(w, r, err)
			return
		}
	}
	v, err := h.S.Summary(r.Context(), uid(r), q.Get("period"), q.Get("end"))
	respond(w, r, http.StatusOK, v, err)
}

func (h Handler) insights(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Period string `json:"period"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if err := h.require(r, EntInsights); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if body.Period == "month" {
		if err := h.require(r, EntProgressReports); err != nil {
			httpx.Fail(w, r, err)
			return
		}
	}
	if h.Insights == nil {
		httpx.Fail(w, r, httpx.NewError(http.StatusServiceUnavailable, httpx.CodeAINotConfigured, "AI insights are not configured on this server."))
		return
	}
	sum, err := h.S.Summary(r.Context(), uid(r), body.Period, "")
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	v, err := h.Insights.Insights(r.Context(), uid(r), sum)
	respond(w, r, http.StatusOK, v, err)
}

func (h Handler) getReminders(w http.ResponseWriter, r *http.Request) {
	v, err := h.S.Reminders(r.Context(), uid(r))
	respond(w, r, http.StatusOK, v, err)
}

func (h Handler) putReminders(w http.ResponseWriter, r *http.Request) {
	var in ReminderSettings
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	v, err := h.S.PutReminders(r.Context(), uid(r), in)
	respond(w, r, http.StatusOK, v, err)
}

func (h Handler) registerDevice(w http.ResponseWriter, r *http.Request) {
	var in DeviceInput
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if err := h.S.RegisterDevice(r.Context(), uid(r), in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h Handler) unregisterDevice(w http.ResponseWriter, r *http.Request) {
	if err := h.S.UnregisterDevice(r.Context(), uid(r), chi.URLParam(r, "token")); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}
