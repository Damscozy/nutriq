package subscriptions

import (
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

// Handler serves the authenticated subscription endpoints. Every route acts only on the caller's own record.
type Handler struct{ S *Service }

func (h Handler) Routes(r chi.Router) {
	r.Get("/subscription", h.legacy) // pre-Phase-12 clients
	r.Get("/subscriptions", h.status)
	r.Get("/subscriptions/status", h.status)
	r.Get("/subscriptions/offerings", h.offerings)
	r.Get("/subscriptions/entitlements", h.entitlements)
	r.Get("/subscriptions/history", h.history)
	r.Post("/subscriptions/sync", h.sync("sync"))
	r.Post("/subscriptions/restore", h.sync("restore"))
}

func reply(w http.ResponseWriter, r *http.Request, v any, err error) {
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, v)
}

func (h Handler) legacy(w http.ResponseWriter, r *http.Request) {
	v, err := h.S.Legacy(r.Context(), middleware.MustUserID(r.Context()))
	reply(w, r, v, err)
}

func (h Handler) status(w http.ResponseWriter, r *http.Request) {
	v, err := h.S.Status(r.Context(), middleware.MustUserID(r.Context()))
	reply(w, r, v, err)
}

func (h Handler) offerings(w http.ResponseWriter, r *http.Request) {
	v, err := h.S.Offerings(r.Context(), middleware.MustUserID(r.Context()))
	reply(w, r, v, err)
}

func (h Handler) entitlements(w http.ResponseWriter, r *http.Request) {
	v, err := h.S.Entitlements(r.Context(), middleware.MustUserID(r.Context()))
	reply(w, r, v, err)
}

func (h Handler) history(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	var before *time.Time
	if b := q.Get("before"); b != "" {
		t, err := time.Parse(time.RFC3339Nano, b)
		if err != nil {
			httpx.Fail(w, r, httpx.Validation(map[string]string{"before": "must be an RFC 3339 timestamp"}))
			return
		}
		before = &t
	}
	limit := 0
	if l := q.Get("limit"); l != "" {
		n, err := strconv.Atoi(l)
		if err != nil || n < 1 || n > 100 {
			httpx.Fail(w, r, httpx.Validation(map[string]string{"limit": "must be between 1 and 100"}))
			return
		}
		limit = n
	}
	v, err := h.S.History(r.Context(), middleware.MustUserID(r.Context()), before, limit)
	reply(w, r, v, err)
}

// sync takes no body: the server reads the caller's state from RevenueCat by the authenticated user id.
func (h Handler) sync(source string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		v, err := h.S.Sync(r.Context(), middleware.MustUserID(r.Context()), source)
		reply(w, r, v, err)
	}
}
