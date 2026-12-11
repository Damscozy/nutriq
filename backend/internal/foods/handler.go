package foods

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/httpx"
)

type Handler struct{ S Service }

func (h Handler) Routes(r chi.Router) {
	r.Get("/foods", h.list)
	r.Get("/foods/categories", h.categories)
	r.Get("/foods/{id}", h.get)
}

func splitCSV(s string) []string {
	var out []string
	for _, p := range strings.Split(s, ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

func (h Handler) list(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	limit, _ := strconv.Atoi(q.Get("limit"))
	var ids []uuid.UUID
	for _, s := range splitCSV(q.Get("ids")) {
		id, err := uuid.Parse(s)
		if err != nil {
			httpx.Fail(w, r, httpx.Validation(map[string]string{"ids": "must be a comma-separated list of ids"}))
			return
		}
		ids = append(ids, id)
	}
	page, err := h.S.Search(r.Context(), Query{
		Q: q.Get("q"), Category: q.Get("category"), Diet: q.Get("diet"), Country: q.Get("country"),
		ExcludeAllergens: splitCSV(q.Get("exclude_allergens")), IDs: ids, Limit: limit, Cursor: q.Get("cursor"),
	})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, page)
}

func (h Handler) categories(w http.ResponseWriter, r *http.Request) {
	c, err := h.S.Categories(r.Context())
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, c)
}

func (h Handler) get(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	f, err := h.S.Get(r.Context(), id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, f)
}
