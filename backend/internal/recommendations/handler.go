package recommendations

import (
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

type Handler struct{ S Service }

func (h Handler) Routes(r chi.Router) {
	r.Get("/recommendations/foods", h.foods)
	r.Post("/recommendations/feedback", h.feedback)
	r.Get("/recommendations/feedback", h.listFeedback)
	r.Delete("/recommendations/feedback/{id}", h.deleteFeedback)
	r.Get("/recommendations/preferences", h.preferences)
	r.Patch("/recommendations/preferences", h.setPreference)
	r.Delete("/recommendations/preferences", h.reset)
}

func (h Handler) foods(w http.ResponseWriter, r *http.Request) {
	limit := 0
	if s := r.URL.Query().Get("limit"); s != "" {
		n, err := strconv.Atoi(s)
		if err != nil {
			httpx.Fail(w, r, httpx.Validation(map[string]string{"limit": "must be a number"}))
			return
		}
		limit = n
	}
	out, err := h.S.Foods(r.Context(), middleware.MustUserID(r.Context()), r.URL.Query().Get("slot"), limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

func (h Handler) feedback(w http.ResponseWriter, r *http.Request) {
	var in FeedbackInput
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.RecordFeedback(r.Context(), middleware.MustUserID(r.Context()), in)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, out)
}

func (h Handler) listFeedback(w http.ResponseWriter, r *http.Request) {
	out, err := h.S.ListFeedback(r.Context(), middleware.MustUserID(r.Context()))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"items": out})
}

func (h Handler) deleteFeedback(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	if err := h.S.DeleteFeedback(r.Context(), middleware.MustUserID(r.Context()), id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h Handler) preferences(w http.ResponseWriter, r *http.Request) {
	out, err := h.S.Preferences(r.Context(), middleware.MustUserID(r.Context()))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"items": out})
}

func (h Handler) setPreference(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Dimension string `json:"dimension"`
		Key       string `json:"key"`
		Status    string `json:"status"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	uid := middleware.MustUserID(r.Context())
	if err := h.S.SetPreferenceStatus(r.Context(), uid, in.Dimension, in.Key, in.Status); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	h.preferences(w, r)
}

func (h Handler) reset(w http.ResponseWriter, r *http.Request) {
	if err := h.S.Reset(r.Context(), middleware.MustUserID(r.Context()), r.URL.Query().Get("include_feedback") == "true"); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}
