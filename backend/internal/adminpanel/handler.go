package adminpanel

import (
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

type Handler struct{ S *Service }

// StaffRoutes are for every role that may open the dashboard.
func (h Handler) StaffRoutes(r chi.Router) {
	r.Get("/admin/me", func(w http.ResponseWriter, r *http.Request) {
		v, err := h.S.Me(r.Context(), middleware.MustUserID(r.Context()))
		reply(w, r, v, err)
	})
}

// AdminRoutes must be mounted behind an admin role check.
func (h Handler) AdminRoutes(r chi.Router) {
	r.Get("/admin/overview", func(w http.ResponseWriter, r *http.Request) {
		v, err := h.S.Overview(r.Context())
		reply(w, r, v, err)
	})
	r.Get("/admin/audit", h.audit)
	r.Get("/admin/users", h.people)
	r.Get("/admin/users/{id}", h.person)
	r.Patch("/admin/users/{id}", h.access)
	r.Post("/admin/users/{id}/sign-out", h.signOut)
	r.Post("/admin/users/{id}/sync-purchases", h.sync)
	r.Get("/admin/plans", func(w http.ResponseWriter, r *http.Request) {
		v, err := h.S.Catalogue(r.Context())
		reply(w, r, v, err)
	})
	r.Patch("/admin/plans/{code}", h.plan)
	r.Patch("/admin/plan-features/{code}", h.feature)
	r.Put("/admin/plan-features/{code}/tiers/{tier}", h.grant)
	r.Get("/admin/revenue", h.revenue)
	r.Post("/admin/purchase-events/{id}/retry", h.retry)
	r.Get("/admin/prices", func(w http.ResponseWriter, r *http.Request) {
		v, err := h.S.Prices(r.Context(), r.URL.Query().Get("store"))
		reply(w, r, v, err)
	})
	r.Get("/admin/price-changes", func(w http.ResponseWriter, r *http.Request) {
		v, err := h.S.PriceChanges(r.Context())
		reply(w, r, map[string]any{"items": v}, err)
	})
	r.Post("/admin/price-changes", h.createPrice)
	r.Get("/admin/price-changes/{id}", h.getPrice)
	r.Post("/admin/price-changes/{id}/apply", h.applyPrice)
	r.Post("/admin/price-changes/{id}/discard", h.discardPrice)
}

// InviteRoutes must be mounted behind an admin role check.
func (h Handler) InviteRoutes(r chi.Router) {
	r.Post("/admin/invites", func(w http.ResponseWriter, r *http.Request) {
		if in, ok := decode[InviteInput](w, r); ok {
			out, err := h.S.Invite(r.Context(), middleware.MustUserID(r.Context()), in)
			reply(w, r, out, err)
		}
	})
	r.Post("/admin/users/{id}/invite", func(w http.ResponseWriter, r *http.Request) {
		withID(w, r, func(actor, id uuid.UUID) {
			out, err := h.S.ResendInvite(r.Context(), actor, id)
			reply(w, r, out, err)
		})
	})
	r.Delete("/admin/users/{id}/invite", func(w http.ResponseWriter, r *http.Request) {
		withID(w, r, func(actor, id uuid.UUID) { done(w, r, h.S.CancelInvite(r.Context(), actor, id)) })
	})
}

func reply(w http.ResponseWriter, r *http.Request, v any, err error) {
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, v)
}

func done(w http.ResponseWriter, r *http.Request, err error) {
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

// withID passes the acting admin and the id in the path; a malformed id is simply not found.
func withID(w http.ResponseWriter, r *http.Request, fn func(actor, id uuid.UUID)) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	fn(middleware.MustUserID(r.Context()), id)
}

func decode[T any](w http.ResponseWriter, r *http.Request) (T, bool) {
	var in T
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return in, false
	}
	return in, true
}

func optional(r *http.Request, k string) *string {
	if v := r.URL.Query().Get(k); v != "" {
		return &v
	}
	return nil
}

func pageParams(r *http.Request, v *httpx.Validator) (before *time.Time, limit int32) {
	if s := optional(r, "before"); s != nil {
		t, err := time.Parse(time.RFC3339Nano, *s)
		v.Check(err == nil, "before", "must be an RFC 3339 time")
		before = &t
	}
	if s := optional(r, "limit"); s != nil {
		n, err := strconv.Atoi(*s)
		v.Check(err == nil && n >= 1 && n <= 100, "limit", "must be 1 to 100")
		limit = int32(min(max(n, 0), 100))
	}
	return before, limit
}

func (h Handler) audit(w http.ResponseWriter, r *http.Request) {
	v := httpx.NewValidator()
	before, limit := pageParams(r, v)
	if err := v.Err(); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.Audit(r.Context(), optional(r, "area"), optional(r, "key"), before, limit)
	reply(w, r, out, err)
}

func (h Handler) people(w http.ResponseWriter, r *http.Request) {
	f := PeopleFilter{Search: optional(r, "q"), Role: optional(r, "role"), Status: optional(r, "status")}
	v := httpx.NewValidator()
	f.Before, f.Limit = pageParams(r, v)
	v.Check(f.Role == nil || slices.Contains(allRoles, *f.Role), "role", "is not a known role")
	v.Check(f.Search == nil || len(*f.Search) <= 100, "q", "is too long")
	if s := optional(r, "paid"); s != nil {
		b, err := strconv.ParseBool(*s)
		v.Check(err == nil, "paid", "must be true or false")
		f.Paid = &b
	}
	if s := optional(r, "before_id"); s != nil {
		id, err := uuid.Parse(*s)
		v.Check(err == nil, "before_id", "must be a UUID")
		f.BeforeID = &id
	}
	v.Check((f.Before == nil) == (f.BeforeID == nil), "before_id", "goes together with before")
	if err := v.Err(); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.People(r.Context(), f)
	reply(w, r, out, err)
}

func (h Handler) person(w http.ResponseWriter, r *http.Request) {
	withID(w, r, func(_, id uuid.UUID) {
		out, err := h.S.Person(r.Context(), id)
		reply(w, r, out, err)
	})
}

func (h Handler) access(w http.ResponseWriter, r *http.Request) {
	withID(w, r, func(actor, id uuid.UUID) {
		if in, ok := decode[AccessInput](w, r); ok {
			done(w, r, h.S.SetAccess(r.Context(), actor, id, in))
		}
	})
}

func (h Handler) signOut(w http.ResponseWriter, r *http.Request) {
	withID(w, r, func(actor, id uuid.UUID) { done(w, r, h.S.SignOutEverywhere(r.Context(), actor, id)) })
}

func (h Handler) sync(w http.ResponseWriter, r *http.Request) {
	withID(w, r, func(actor, id uuid.UUID) {
		out, err := h.S.SyncPerson(r.Context(), actor, id)
		reply(w, r, out, err)
	})
}

func (h Handler) plan(w http.ResponseWriter, r *http.Request) {
	if in, ok := decode[PlanPatch](w, r); ok {
		out, err := h.S.UpdatePlan(r.Context(), middleware.MustUserID(r.Context()), chi.URLParam(r, "code"), in)
		reply(w, r, out, err)
	}
}

func (h Handler) feature(w http.ResponseWriter, r *http.Request) {
	if in, ok := decode[FeaturePatch](w, r); ok {
		done(w, r, h.S.UpdateFeature(r.Context(), middleware.MustUserID(r.Context()), chi.URLParam(r, "code"), in))
	}
}

func (h Handler) grant(w http.ResponseWriter, r *http.Request) {
	if in, ok := decode[Grant](w, r); ok {
		done(w, r, h.S.SetGrant(r.Context(), middleware.MustUserID(r.Context()), chi.URLParam(r, "code"), chi.URLParam(r, "tier"), in))
	}
}

func (h Handler) revenue(w http.ResponseWriter, r *http.Request) {
	to := h.S.now().Truncate(24 * time.Hour)
	from := to.AddDate(0, 0, -29)
	v := httpx.NewValidator()
	for k, dst := range map[string]*time.Time{"from": &from, "to": &to} {
		if s := optional(r, k); s != nil {
			t, ok := httpx.ParseDate(*s)
			v.Check(ok, k, "must be a date (YYYY-MM-DD)")
			*dst = t
		}
	}
	v.Check(!to.Before(from) && to.Sub(from) <= 366*24*time.Hour, "from", "must be before to, at most 366 days apart")
	if err := v.Err(); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.Revenue(r.Context(), from, to)
	reply(w, r, out, err)
}

func (h Handler) retry(w http.ResponseWriter, r *http.Request) {
	withID(w, r, func(actor, id uuid.UUID) {
		out, err := h.S.RetryWebhook(r.Context(), actor, id)
		reply(w, r, map[string]string{"outcome": out}, err)
	})
}

func (h Handler) createPrice(w http.ResponseWriter, r *http.Request) {
	if in, ok := decode[PriceChangeInput](w, r); ok {
		out, err := h.S.CreatePriceChange(r.Context(), middleware.MustUserID(r.Context()), in)
		reply(w, r, out, err)
	}
}

func (h Handler) getPrice(w http.ResponseWriter, r *http.Request) {
	withID(w, r, func(_, id uuid.UUID) {
		out, err := h.S.PriceChange(r.Context(), id)
		reply(w, r, out, err)
	})
}

func (h Handler) applyPrice(w http.ResponseWriter, r *http.Request) {
	withID(w, r, func(actor, id uuid.UUID) {
		if in, ok := decode[ApplyInput](w, r); ok {
			out, err := h.S.ApplyPriceChange(r.Context(), actor, id, in)
			reply(w, r, out, err)
		}
	})
}

func (h Handler) discardPrice(w http.ResponseWriter, r *http.Request) {
	withID(w, r, func(actor, id uuid.UUID) {
		out, err := h.S.DiscardPriceChange(r.Context(), actor, id)
		reply(w, r, out, err)
	})
}
