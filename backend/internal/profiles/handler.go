package profiles

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

type Handler struct{ S Service }

func (h Handler) Routes(r chi.Router) {
	r.Get("/profile", h.get)
	r.Patch("/profile", h.patch)
	r.Get("/nutrition/targets", h.targets)
}

func (h Handler) get(w http.ResponseWriter, r *http.Request) {
	p, err := h.S.Get(r.Context(), middleware.MustUserID(r.Context()))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, p)
}

func (h Handler) patch(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 64<<10))
	if err != nil || !json.Valid(body) {
		httpx.Fail(w, r, httpx.BadRequest("Request body is not valid JSON."))
		return
	}
	p, flagged, err := h.S.Patch(r.Context(), middleware.MustUserID(r.Context()), body)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	if len(flagged) > 0 {
		w.Header().Set("X-Plans-Flagged", joinIDs(flagged))
	}
	httpx.JSON(w, http.StatusOK, p)
}

func (h Handler) targets(w http.ResponseWriter, r *http.Request) {
	t, err := h.S.Targets(r.Context(), middleware.MustUserID(r.Context()))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, t)
}

func joinIDs(ids []uuid.UUID) string {
	s := make([]string, len(ids))
	for i, id := range ids {
		s[i] = id.String()
	}
	return strings.Join(s, ",")
}
