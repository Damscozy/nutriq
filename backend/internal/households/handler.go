package households

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

type Handler struct{ S Service }

func (h Handler) Routes(r chi.Router) {
	r.Post("/households", h.create)
	r.Get("/households/me", h.get)
	r.Patch("/households/me", h.rename)
	r.Delete("/households/me", h.delete)
	r.Patch("/households/me/membership", h.updateSelf)
	r.Delete("/households/me/membership", h.leave)
	r.Get("/households/me/invites", h.invites)
	r.Post("/households/me/invites", h.createInvite)
	r.Delete("/households/me/invites/{id}", h.revokeInvite)
	r.Patch("/households/me/members/{userID}", h.setRole)
	r.Delete("/households/me/members/{userID}", h.remove)
	r.Get("/households/me/events", h.events)
	r.Get("/households/me/foods/{id}/check", h.checkFood)
}

// JoinRoutes is mounted separately so it can have a tight rate limit (invite codes must not be guessable).
func (h Handler) JoinRoutes(r chi.Router) {
	r.Post("/households/join", h.join)
}

func pathID(r *http.Request, key string) (uuid.UUID, bool) {
	id, err := uuid.Parse(chi.URLParam(r, key))
	return id, err == nil
}

func respond(w http.ResponseWriter, r *http.Request, status int, v any, err error) {
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, status, v)
}

func (h Handler) create(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name string `json:"name"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.Create(r.Context(), middleware.MustUserID(r.Context()), in.Name)
	respond(w, r, http.StatusCreated, out, err)
}

func (h Handler) get(w http.ResponseWriter, r *http.Request) {
	out, err := h.S.Get(r.Context(), middleware.MustUserID(r.Context()))
	respond(w, r, http.StatusOK, out, err)
}

func (h Handler) rename(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name string `json:"name"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.Rename(r.Context(), middleware.MustUserID(r.Context()), in.Name)
	respond(w, r, http.StatusOK, out, err)
}

func (h Handler) delete(w http.ResponseWriter, r *http.Request) {
	if err := h.S.Delete(r.Context(), middleware.MustUserID(r.Context())); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h Handler) updateSelf(w http.ResponseWriter, r *http.Request) {
	var in struct {
		DisplayName     *string `json:"display_name"`
		ShareFoodSafety *bool   `json:"share_food_safety"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.UpdateSelf(r.Context(), middleware.MustUserID(r.Context()), in.DisplayName, in.ShareFoodSafety)
	respond(w, r, http.StatusOK, out, err)
}

func (h Handler) leave(w http.ResponseWriter, r *http.Request) {
	if err := h.S.Leave(r.Context(), middleware.MustUserID(r.Context())); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h Handler) invites(w http.ResponseWriter, r *http.Request) {
	out, err := h.S.Invites(r.Context(), middleware.MustUserID(r.Context()))
	respond(w, r, http.StatusOK, map[string]any{"items": out}, err)
}

func (h Handler) createInvite(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Role string `json:"role"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.CreateInvite(r.Context(), middleware.MustUserID(r.Context()), in.Role)
	respond(w, r, http.StatusCreated, out, err)
}

func (h Handler) revokeInvite(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	if err := h.S.RevokeInvite(r.Context(), middleware.MustUserID(r.Context()), id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h Handler) join(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Code string `json:"code"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.Join(r.Context(), middleware.MustUserID(r.Context()), in.Code)
	respond(w, r, http.StatusOK, out, err)
}

func (h Handler) setRole(w http.ResponseWriter, r *http.Request) {
	target, ok := pathID(r, "userID")
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	var in struct {
		Role string `json:"role"`
	}
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.SetRole(r.Context(), middleware.MustUserID(r.Context()), target, in.Role)
	respond(w, r, http.StatusOK, out, err)
}

func (h Handler) remove(w http.ResponseWriter, r *http.Request) {
	target, ok := pathID(r, "userID")
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	if err := h.S.RemoveMember(r.Context(), middleware.MustUserID(r.Context()), target); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h Handler) events(w http.ResponseWriter, r *http.Request) {
	out, err := h.S.Events(r.Context(), middleware.MustUserID(r.Context()))
	respond(w, r, http.StatusOK, map[string]any{"items": out}, err)
}

func (h Handler) checkFood(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	out, err := h.S.CheckFood(r.Context(), middleware.MustUserID(r.Context()), id)
	respond(w, r, http.StatusOK, out, err)
}
