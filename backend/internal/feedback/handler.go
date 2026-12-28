package feedback

import (
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

type Handler struct{ S Service }

func (h Handler) Routes(r chi.Router) {
	r.Post("/feedback", h.submit)
	r.Get("/feedback", h.listOwn)
	r.Get("/feedback/{id}", h.getOwn)
	r.Post("/feedback/{id}/attachments", h.attach)
}

// AdminRoutes must be mounted behind a role check (admin or nutrition_data_manager).
func (h Handler) AdminRoutes(r chi.Router) {
	r.Get("/admin/feedback", h.inbox)
	r.Get("/admin/feedback/summary", h.summary)
	r.Get("/admin/feedback/{id}", h.adminGet)
	r.Patch("/admin/feedback/{id}", h.triage)
	r.Get("/admin/feedback/{id}/attachments/{aid}", h.attachment)
}

func id(r *http.Request, name string) (uuid.UUID, bool) {
	v, err := uuid.Parse(chi.URLParam(r, name))
	return v, err == nil
}

func (h Handler) submit(w http.ResponseWriter, r *http.Request) {
	var in Input
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.Submit(r.Context(), middleware.MustUserID(r.Context()), in)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, out)
}

func (h Handler) listOwn(w http.ResponseWriter, r *http.Request) {
	out, err := h.S.ListOwn(r.Context(), middleware.MustUserID(r.Context()))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"items": out})
}

func (h Handler) getOwn(w http.ResponseWriter, r *http.Request) {
	fid, ok := id(r, "id")
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	out, err := h.S.GetOwn(r.Context(), middleware.MustUserID(r.Context()), fid)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

func (h Handler) attach(w http.ResponseWriter, r *http.Request) {
	fid, ok := id(r, "id")
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	var in AttachmentInput
	// Base64 adds a third: 3 MB of image is about 4 MB of JSON.
	if err := httpx.DecodeLimit(w, r, &in, 5<<20); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.Attach(r.Context(), middleware.MustUserID(r.Context()), fid, in)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, out)
}

func optional(r *http.Request, k string) *string {
	if v := r.URL.Query().Get(k); v != "" {
		return &v
	}
	return nil
}

func (h Handler) inbox(w http.ResponseWriter, r *http.Request) {
	f := InboxFilter{Status: optional(r, "status"), Kind: optional(r, "kind")}
	v := httpx.NewValidator()
	if s := optional(r, "food_id"); s != nil {
		u, err := uuid.Parse(*s)
		v.Check(err == nil, "food_id", "must be a UUID")
		f.FoodID = &u
	}
	if s := optional(r, "before"); s != nil {
		t, err := time.Parse(time.RFC3339Nano, *s)
		v.Check(err == nil, "before", "must be an RFC 3339 time")
		f.Before = &t
	}
	if s := optional(r, "limit"); s != nil {
		n, err := strconv.Atoi(*s)
		v.Check(err == nil && n >= 1 && n <= 100, "limit", "must be 1 to 100")
		f.Limit = int32(n)
	}
	if err := v.Err(); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.Inbox(r.Context(), f)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

func (h Handler) summary(w http.ResponseWriter, r *http.Request) {
	out, err := h.S.Summary(r.Context())
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

func (h Handler) adminGet(w http.ResponseWriter, r *http.Request) {
	fid, ok := id(r, "id")
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	out, err := h.S.AdminGet(r.Context(), fid)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

func (h Handler) triage(w http.ResponseWriter, r *http.Request) {
	fid, ok := id(r, "id")
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	var in TriageInput
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.Triage(r.Context(), middleware.MustUserID(r.Context()), fid, in)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

func (h Handler) attachment(w http.ResponseWriter, r *http.Request) {
	fid, ok1 := id(r, "id")
	aid, ok2 := id(r, "aid")
	if !ok1 || !ok2 {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	a, err := h.S.AttachmentData(r.Context(), fid, aid)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", a.ContentType)
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Disposition", "inline")
	_, _ = w.Write(a.Data)
}
