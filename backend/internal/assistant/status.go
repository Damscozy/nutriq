// Package assistant is the AI nutrition assistant. All AI orchestration happens here, server-side (ADR-003).
package assistant

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/nutriq/backend/internal/httpx"
)

type Status struct {
	Configured bool    `json:"configured"`
	Model      *string `json:"model"`
}

// StatusHandler reports whether the AI provider is configured. When OPENAI_API_KEY is absent the assistant is
// explicitly unavailable (configured=false); nothing is mocked.
type StatusHandler struct {
	Configured bool
	Model      string
}

func (h StatusHandler) Routes(r chi.Router) { r.Get("/assistant/status", h.status) }

func (h StatusHandler) status(w http.ResponseWriter, r *http.Request) {
	s := Status{Configured: h.Configured}
	if h.Configured {
		m := h.Model
		s.Model = &m
	}
	httpx.JSON(w, http.StatusOK, s)
}
