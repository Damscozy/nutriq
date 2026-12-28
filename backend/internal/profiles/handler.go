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
	r.Put("/profile", h.put)
	// PATCH /profile edits app settings (theme, water target); every other field has its own section endpoint.
	r.Patch("/profile", h.section(SecSettings))
	for _, name := range Sections {
		if name != SecSettings {
			r.Patch("/profile/"+name, h.section(name))
		}
	}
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

// ReadBody reads a JSON body of at most 64 KiB.
func ReadBody(w http.ResponseWriter, r *http.Request) (json.RawMessage, error) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 64<<10))
	if err != nil || !json.Valid(body) {
		return nil, httpx.BadRequest("Request body is not valid JSON.")
	}
	return body, nil
}

func (h Handler) section(name string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		body, err := ReadBody(w, r)
		if err != nil {
			httpx.Fail(w, r, err)
			return
		}
		res, err := h.S.Apply(r.Context(), middleware.MustUserID(r.Context()), []Update{{Section: name, Raw: body}}, SourceProfile, false)
		if err != nil {
			httpx.Fail(w, r, err)
			return
		}
		writeResult(w, res)
	}
}

func (h Handler) put(w http.ResponseWriter, r *http.Request) {
	body, err := ReadBody(w, r)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	var sections map[string]json.RawMessage
	if err := json.Unmarshal(body, &sections); err != nil || sections == nil {
		httpx.Fail(w, r, httpx.BadRequest("Request body must be a JSON object of profile sections."))
		return
	}
	res, err := h.S.Replace(r.Context(), middleware.MustUserID(r.Context()), sections)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	writeResult(w, res)
}

func writeResult(w http.ResponseWriter, res Result) {
	if len(res.PlansFlagged) > 0 {
		w.Header().Set("X-Plans-Flagged", joinIDs(res.PlansFlagged))
	}
	httpx.JSON(w, http.StatusOK, res)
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
