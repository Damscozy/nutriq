package experiments

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

type Handler struct{ S Service }

func (h Handler) Routes(r chi.Router) {
	r.Get("/flags", h.evaluate)
	r.Post("/experiments/{key}/exposures", h.exposure)
	r.Post("/experiments/{key}/conversions", h.conversion)
}

// AdminRoutes must be mounted behind an admin role check.
func (h Handler) AdminRoutes(r chi.Router) {
	r.Get("/admin/flags", h.listFlags)
	r.Post("/admin/flags", h.createFlag)
	r.Patch("/admin/flags/{key}", h.updateFlag)
	r.Get("/admin/flags/{key}/audit", h.audit("flag"))
	r.Get("/admin/experiments", h.listExperiments)
	r.Post("/admin/experiments", h.createExperiment)
	r.Get("/admin/experiments/{key}", h.getExperiment)
	r.Patch("/admin/experiments/{key}", h.updateExperiment)
	r.Post("/admin/experiments/{key}/{action:start|pause|complete|rollback}", h.transition)
	r.Get("/admin/experiments/{key}/results", h.results)
	r.Get("/admin/experiments/{key}/audit", h.audit("experiment"))
}

// RequireFeature refuses a request while the app feature behind it is switched off for the caller, so older app versions
// that still show it are covered too. Deleting stays possible: people can always remove their data or leave.
func (s Service) RequireFeature(key string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodDelete {
				on, err := s.IsEnabled(r.Context(), middleware.MustUserID(r.Context()), key)
				if err == nil && !on {
					err = httpx.NewError(http.StatusForbidden, httpx.CodeFeatureDisabled, "This feature is not available right now.")
				}
				if err != nil {
					httpx.Fail(w, r, err)
					return
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

func respond[T any](w http.ResponseWriter, r *http.Request, status int, v T, err error) {
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, status, v)
}

func (h Handler) evaluate(w http.ResponseWriter, r *http.Request) {
	out, err := h.S.Evaluate(r.Context(), middleware.MustUserID(r.Context()))
	respond(w, r, http.StatusOK, out, err)
}

func (h Handler) exposure(w http.ResponseWriter, r *http.Request) {
	ok, err := h.S.RecordExposure(r.Context(), middleware.MustUserID(r.Context()), chi.URLParam(r, "key"))
	respond(w, r, http.StatusOK, map[string]bool{"recorded": ok}, err)
}

func (h Handler) conversion(w http.ResponseWriter, r *http.Request) {
	var in ConversionInput
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	ok, err := h.S.RecordConversion(r.Context(), middleware.MustUserID(r.Context()), chi.URLParam(r, "key"), in)
	respond(w, r, http.StatusOK, map[string]bool{"recorded": ok}, err)
}

func (h Handler) listFlags(w http.ResponseWriter, r *http.Request) {
	out, err := h.S.ListFlags(r.Context())
	respond(w, r, http.StatusOK, map[string]any{"flags": out}, err)
}

func (h Handler) createFlag(w http.ResponseWriter, r *http.Request) {
	var in FlagInput
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.CreateFlag(r.Context(), middleware.MustUserID(r.Context()), in)
	respond(w, r, http.StatusCreated, out, err)
}

func (h Handler) updateFlag(w http.ResponseWriter, r *http.Request) {
	var in FlagInput
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if in.Key != "" && in.Key != chi.URLParam(r, "key") {
		httpx.Fail(w, r, httpx.Validation(map[string]string{"key": "cannot be changed"}))
		return
	}
	in.Key = chi.URLParam(r, "key")
	out, err := h.S.UpdateFlag(r.Context(), middleware.MustUserID(r.Context()), in.Key, in)
	respond(w, r, http.StatusOK, out, err)
}

func (h Handler) listExperiments(w http.ResponseWriter, r *http.Request) {
	out, err := h.S.ListExperiments(r.Context())
	respond(w, r, http.StatusOK, map[string]any{"experiments": out}, err)
}

func (h Handler) getExperiment(w http.ResponseWriter, r *http.Request) {
	out, err := h.S.GetExperiment(r.Context(), chi.URLParam(r, "key"))
	respond(w, r, http.StatusOK, out, err)
}

func (h Handler) createExperiment(w http.ResponseWriter, r *http.Request) {
	var in ExperimentInput
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.CreateExperiment(r.Context(), middleware.MustUserID(r.Context()), in)
	respond(w, r, http.StatusCreated, out, err)
}

func (h Handler) updateExperiment(w http.ResponseWriter, r *http.Request) {
	var in ExperimentInput
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if in.Key != "" && in.Key != chi.URLParam(r, "key") {
		httpx.Fail(w, r, httpx.Validation(map[string]string{"key": "cannot be changed"}))
		return
	}
	out, err := h.S.UpdateExperiment(r.Context(), middleware.MustUserID(r.Context()), chi.URLParam(r, "key"), in)
	respond(w, r, http.StatusOK, out, err)
}

func (h Handler) transition(w http.ResponseWriter, r *http.Request) {
	var in struct {
		WinningVariant *string `json:"winning_variant"`
	}
	if r.ContentLength != 0 {
		if err := httpx.Decode(w, r, &in); err != nil {
			httpx.Fail(w, r, err)
			return
		}
	}
	out, err := h.S.Transition(r.Context(), middleware.MustUserID(r.Context()), chi.URLParam(r, "key"), chi.URLParam(r, "action"), in.WinningVariant)
	respond(w, r, http.StatusOK, out, err)
}

func (h Handler) results(w http.ResponseWriter, r *http.Request) {
	out, err := h.S.Results(r.Context(), chi.URLParam(r, "key"))
	respond(w, r, http.StatusOK, out, err)
}

func (h Handler) audit(entity string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		out, err := h.S.Audit(r.Context(), entity, chi.URLParam(r, "key"))
		respond(w, r, http.StatusOK, map[string]any{"entries": out}, err)
	}
}
