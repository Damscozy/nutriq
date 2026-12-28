package productanalytics

import (
	"encoding/csv"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

type Handler struct{ S Service }

// Routes are for any signed-in user (onboarding events arrive before email verification).
func (h Handler) Routes(r chi.Router) {
	r.Post("/analytics/events", h.ingest)
	r.Get("/analytics/consent", h.getConsent)
	r.Put("/analytics/consent", h.putConsent)
}

// AdminRoutes must be mounted behind a role check (admin or analyst). Responses are aggregates only.
func (h Handler) AdminRoutes(r chi.Router) {
	r.Get("/admin/analytics/overview", h.overview)
	r.Get("/admin/analytics/events", h.events)
	r.Get("/admin/analytics/funnel", h.funnel)
	r.Get("/admin/analytics/screens", h.screens)
	r.Get("/admin/analytics/retention", h.retention)
	r.Get("/admin/analytics/export.csv", h.export)
}

func (h Handler) ingest(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Events []EventInput `json:"events"`
	}
	if err := httpx.DecodeLimit(w, r, &in, 256<<10); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	res, err := h.S.Ingest(r.Context(), middleware.MustUserID(r.Context()), in.Events)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusAccepted, res)
}

func (h Handler) getConsent(w http.ResponseWriter, r *http.Request) {
	c, err := h.S.GetConsent(r.Context(), middleware.MustUserID(r.Context()))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, c)
}

func (h Handler) putConsent(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Enabled *bool `json:"enabled"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if in.Enabled == nil {
		httpx.Fail(w, r, httpx.Validation(map[string]string{"enabled": "is required"}))
		return
	}
	c, err := h.S.SetConsent(r.Context(), middleware.MustUserID(r.Context()), *in.Enabled)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, c)
}

func (h Handler) rng(r *http.Request) (Range, error) {
	return ParseRange(r.URL.Query().Get("from"), r.URL.Query().Get("to"), h.S.now().UTC())
}

func (h Handler) overview(w http.ResponseWriter, r *http.Request) {
	rg, err := h.rng(r)
	if err == nil {
		var out Overview
		if out, err = h.S.Overview(r.Context(), rg); err == nil {
			httpx.JSON(w, http.StatusOK, out)
			return
		}
	}
	httpx.Fail(w, r, err)
}

func (h Handler) events(w http.ResponseWriter, r *http.Request) {
	rg, err := h.rng(r)
	if err == nil {
		var out []EventCount
		if out, err = h.S.EventCounts(r.Context(), rg); err == nil {
			httpx.JSON(w, http.StatusOK, map[string]any{"from": day(rg.From), "to": day(rg.To), "events": out})
			return
		}
	}
	httpx.Fail(w, r, err)
}

func (h Handler) screens(w http.ResponseWriter, r *http.Request) {
	rg, err := h.rng(r)
	if err == nil {
		var out Screens
		if out, err = h.S.Screens(r.Context(), rg); err == nil {
			httpx.JSON(w, http.StatusOK, out)
			return
		}
	}
	httpx.Fail(w, r, err)
}

func (h Handler) funnel(w http.ResponseWriter, r *http.Request) {
	rg, err := h.rng(r)
	if err == nil {
		wh := 0
		if s := r.URL.Query().Get("window_hours"); s != "" {
			if wh, err = strconv.Atoi(s); err != nil {
				err = httpx.Validation(map[string]string{"window_hours": "must be a number"})
			}
		}
		if err == nil {
			var out Funnel
			if out, err = h.S.Funnel(r.Context(), rg, r.URL.Query().Get("steps"), wh); err == nil {
				httpx.JSON(w, http.StatusOK, out)
				return
			}
		}
	}
	httpx.Fail(w, r, err)
}

func (h Handler) retention(w http.ResponseWriter, r *http.Request) {
	weeks := 0
	if s := r.URL.Query().Get("weeks"); s != "" {
		n, err := strconv.Atoi(s)
		if err != nil {
			httpx.Fail(w, r, httpx.Validation(map[string]string{"weeks": "must be a number"}))
			return
		}
		weeks = n
	}
	out, err := h.S.Retention(r.Context(), weeks)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"cohorts": out})
}

// export streams daily aggregates as CSV: no subject ids, no event payloads.
func (h Handler) export(w http.ResponseWriter, r *http.Request) {
	rg, err := h.rng(r)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	ov, err := h.S.Overview(r.Context(), rg)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	mv := map[string]Movement{}
	for _, m := range ov.PaidMovementDays {
		mv[m.Day] = m
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="nutriq-analytics-`+ov.From+`-`+ov.To+`.csv"`)
	w.Header().Set("Cache-Control", "no-store")
	cw := csv.NewWriter(w)
	_ = cw.Write([]string{"day", "daily_active_users", "paid_starts", "churned"})
	for _, d := range ov.DAU {
		m := mv[d.Day]
		_ = cw.Write([]string{d.Day, strconv.FormatInt(d.Value, 10), strconv.FormatInt(m.PaidStarts, 10), strconv.FormatInt(m.Churned, 10)})
	}
	cw.Flush()
}
