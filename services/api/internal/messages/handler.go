package messages

import (
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

type Handler struct{ S Service }

// PublicRoutes need no sign-in: the token in the email is enough.
func (h Handler) PublicRoutes(r chi.Router) {
	r.Post("/unsubscribe", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Token string `json:"token"`
		}
		if err := httpx.Decode(w, r, &in); err != nil {
			httpx.Fail(w, r, err)
			return
		}
		token, err := uuid.Parse(in.Token)
		if err != nil {
			httpx.Fail(w, r, httpx.ErrNotFound)
			return
		}
		if err := h.S.Unsubscribe(r.Context(), token); err != nil {
			httpx.Fail(w, r, err)
			return
		}
		httpx.NoContent(w)
	})
}

func (h Handler) Routes(r chi.Router) {
	r.Get("/me/message-preferences", func(w http.ResponseWriter, r *http.Request) {
		v, err := h.S.Preferences(r.Context(), middleware.MustUserID(r.Context()))
		reply(w, r, v, err)
	})
	r.Put("/me/message-preferences", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			NewsPush  *bool `json:"news_push"`
			NewsEmail *bool `json:"news_email"`
		}
		if err := httpx.Decode(w, r, &in); err != nil {
			httpx.Fail(w, r, err)
			return
		}
		v := httpx.NewValidator()
		v.Check(in.NewsPush != nil, "news_push", "is required")
		v.Check(in.NewsEmail != nil, "news_email", "is required")
		if err := v.Err(); err != nil {
			httpx.Fail(w, r, err)
			return
		}
		out, err := h.S.SetPreferences(r.Context(), middleware.MustUserID(r.Context()), *in.NewsPush, *in.NewsEmail)
		reply(w, r, out, err)
	})
}

// AdminRoutes must be mounted behind an admin role check.
func (h Handler) AdminRoutes(r chi.Router) {
	r.Get("/admin/messages", func(w http.ResponseWriter, r *http.Request) {
		var before *time.Time
		if s := r.URL.Query().Get("before"); s != "" {
			t, err := time.Parse(time.RFC3339Nano, s)
			if err != nil {
				httpx.Fail(w, r, httpx.Validation(map[string]string{"before": "must be an RFC 3339 time"}))
				return
			}
			before = &t
		}
		out, err := h.S.List(r.Context(), before)
		reply(w, r, out, err)
	})
	r.Get("/admin/messages/reach", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		out, err := h.S.Reach(r.Context(), q.Get("channel"), q.Get("kind"),
			Audience{Tiers: strings.Split(q.Get("tiers"), ","), Countries: strings.Split(q.Get("countries"), ",")})
		reply(w, r, out, err)
	})
	r.Post("/admin/messages", func(w http.ResponseWriter, r *http.Request) {
		var in Input
		if err := httpx.Decode(w, r, &in); err != nil {
			httpx.Fail(w, r, err)
			return
		}
		out, err := h.S.Send(r.Context(), middleware.MustUserID(r.Context()), in)
		reply(w, r, out, err)
	})
	r.Post("/admin/messages/test", func(w http.ResponseWriter, r *http.Request) {
		var in Input
		if err := httpx.Decode(w, r, &in); err != nil {
			httpx.Fail(w, r, err)
			return
		}
		if err := h.S.Test(r.Context(), middleware.MustUserID(r.Context()), in); err != nil {
			httpx.Fail(w, r, err)
			return
		}
		httpx.NoContent(w)
	})
	r.Post("/admin/messages/{id}/cancel", func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.Parse(chi.URLParam(r, "id"))
		if err != nil {
			httpx.Fail(w, r, httpx.ErrNotFound)
			return
		}
		out, err := h.S.Cancel(r.Context(), middleware.MustUserID(r.Context()), id)
		reply(w, r, out, err)
	})
}

func reply(w http.ResponseWriter, r *http.Request, v any, err error) {
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, v)
}
