package assistant

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

type Handler struct {
	Chat Chat
	Q    *db.Queries
	// Quota enforces the per-tier AI message allowance (subscriptions.Gate). Nil disables it (tests only).
	Quota interface {
		CheckAIChat(ctx context.Context, uid uuid.UUID) error
	}
}

func (h Handler) Routes(r chi.Router) {
	r.Get("/assistant/suggestions", h.suggestions)
	r.Get("/assistant/conversations", h.list)
	r.Post("/assistant/conversations", h.create)
	r.Delete("/assistant/conversations/{id}", h.delete)
	r.Get("/assistant/conversations/{id}/messages", h.messages)
	r.Post("/assistant/conversations/{id}/messages", h.send)
}

func convID(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return uuid.Nil, false
	}
	return id, true
}

func (h Handler) suggestions(w http.ResponseWriter, r *http.Request) {
	uid := middleware.MustUserID(r.Context())
	var goal, diet *string
	if p, err := h.Q.GetProfile(r.Context(), uid); err == nil {
		goal = p.Goal
	} else if !database.IsNotFound(err) {
		httpx.Fail(w, r, err)
		return
	}
	rs, err := h.Q.ListDietaryRestrictions(r.Context(), uid)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	for _, x := range rs {
		if x.Restriction == "vegan" || x.Restriction == "vegetarian" || x.Restriction == "pescatarian" {
			d := x.Restriction
			diet = &d
			break
		}
	}
	_, err = h.Q.GetActiveMealPlan(r.Context(), uid)
	httpx.JSON(w, http.StatusOK, Suggestions(goal, diet, err == nil))
}

func (h Handler) list(w http.ResponseWriter, r *http.Request) {
	v, err := h.Chat.Conversations(r.Context(), middleware.MustUserID(r.Context()))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, v)
}

func (h Handler) create(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Title string `json:"title"`
	}
	if r.ContentLength != 0 {
		if err := httpx.Decode(w, r, &body); err != nil {
			httpx.Fail(w, r, err)
			return
		}
	}
	v, err := h.Chat.CreateConversation(r.Context(), middleware.MustUserID(r.Context()), body.Title)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, v)
}

func (h Handler) delete(w http.ResponseWriter, r *http.Request) {
	id, ok := convID(w, r)
	if !ok {
		return
	}
	if err := h.Chat.DeleteConversation(r.Context(), middleware.MustUserID(r.Context()), id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h Handler) messages(w http.ResponseWriter, r *http.Request) {
	id, ok := convID(w, r)
	if !ok {
		return
	}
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
	limit, _ := strconv.Atoi(q.Get("limit"))
	v, err := h.Chat.Messages(r.Context(), middleware.MustUserID(r.Context()), id, before, limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, v)
}

func (h Handler) send(w http.ResponseWriter, r *http.Request) {
	id, ok := convID(w, r)
	if !ok {
		return
	}
	var body SendRequest
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	uid := middleware.MustUserID(r.Context())
	if h.Quota != nil {
		if err := h.Quota.CheckAIChat(r.Context(), uid); err != nil {
			httpx.Fail(w, r, err)
			return
		}
	}
	p, err := h.Chat.Prepare(r.Context(), uid, id, body)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	flusher, canStream := w.(http.Flusher)
	if canStream && strings.Contains(r.Header.Get("Accept"), "text/event-stream") {
		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Connection", "keep-alive")
		w.Header().Set("X-Accel-Buffering", "no")
		w.WriteHeader(http.StatusOK)
		emit := func(event string, data any) {
			b, _ := json.Marshal(data)
			fmt.Fprintf(w, "event: %s\ndata: %s\n\n", event, b)
			flusher.Flush()
		}
		_, _ = h.Chat.Respond(r.Context(), uid, p, emit)
		return
	}
	var userMsg ChatMessage
	reply, err := h.Chat.Respond(r.Context(), uid, p, func(event string, data any) {
		if event == "user_message" {
			userMsg, _ = data.(ChatMessage)
		}
	})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]ChatMessage{"user_message": userMsg, "assistant_message": reply})
}
