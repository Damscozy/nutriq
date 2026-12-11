// Package subscriptions reports the user's plan tier. Billing providers are out of scope for v1: every user has
// a real `free` row and no purchase is ever simulated.
package subscriptions

import (
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

type Subscription struct {
	Tier     string     `json:"tier"`
	Status   string     `json:"status"`
	RenewsAt *time.Time `json:"renews_at"`
	Provider *string    `json:"provider"`
}

type Handler struct{ Q *db.Queries }

func (h Handler) Routes(r chi.Router) { r.Get("/subscription", h.get) }

func (h Handler) get(w http.ResponseWriter, r *http.Request) {
	uid := middleware.MustUserID(r.Context())
	s, err := h.Q.GetSubscription(r.Context(), uid)
	if database.IsNotFound(err) {
		if err = h.Q.EnsureSubscription(r.Context(), uid); err == nil {
			s, err = h.Q.GetSubscription(r.Context(), uid)
		}
	}
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, Subscription{Tier: s.Tier, Status: s.Status, RenewsAt: s.RenewsAt, Provider: s.Provider})
}
