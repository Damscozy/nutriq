package regions

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

type Handler struct{ S Service }

// Routes are for any signed-in user (onboarding needs them before email verification).
func (h Handler) Routes(r chi.Router) {
	r.Get("/regions", h.list(false))
}

// AdminRoutes must be mounted behind an admin role check.
func (h Handler) AdminRoutes(r chi.Router) {
	r.Get("/admin/regions", h.list(true))
	r.Patch("/admin/regions/{code}", h.patchRegion)
	r.Get("/admin/regions/{code}/audit", h.audit("region"))
	r.Patch("/admin/currencies/{code}", h.patchCurrency)
	r.Get("/admin/currencies/{code}/audit", h.audit("currency"))
}

func (h Handler) list(all bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		c, err := h.S.Catalogue(r.Context(), all)
		if err != nil {
			httpx.Fail(w, r, err)
			return
		}
		httpx.JSON(w, http.StatusOK, c)
	}
}

func (h Handler) patchRegion(w http.ResponseWriter, r *http.Request) {
	var p RegionPatch
	if err := httpx.Decode(w, r, &p); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.UpdateRegion(r.Context(), middleware.MustUserID(r.Context()), chi.URLParam(r, "code"), p)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

func (h Handler) patchCurrency(w http.ResponseWriter, r *http.Request) {
	var p struct {
		Enabled *bool `json:"enabled"`
	}
	if err := httpx.Decode(w, r, &p); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if p.Enabled == nil {
		httpx.Fail(w, r, httpx.Validation(map[string]string{"enabled": "is required"}))
		return
	}
	out, err := h.S.SetCurrencyEnabled(r.Context(), middleware.MustUserID(r.Context()), chi.URLParam(r, "code"), *p.Enabled)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

func (h Handler) audit(entity string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		out, err := h.S.Audit(r.Context(), entity, chi.URLParam(r, "code"))
		if err != nil {
			httpx.Fail(w, r, err)
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]any{"entries": out})
	}
}
