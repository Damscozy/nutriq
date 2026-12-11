package foods

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
	"github.com/nutriq/backend/internal/nutrition"
)

type Handler struct{ S Service }

// Routes are the catalogue reads (allowed before email verification, like the rest of /foods*).
func (h Handler) Routes(r chi.Router) {
	r.Get("/foods", h.list)
	r.Get("/foods/search", h.search)
	r.Get("/foods/search/recent", h.recent)
	r.Delete("/foods/search/recent", h.clearRecent)
	r.Get("/foods/popular", h.popular)
	r.Get("/foods/categories", h.categories)
	r.Get("/foods/{id}", h.get)
	r.Get("/foods/{id}/nutrition", h.nutrition)
	r.Get("/foods/{id}/servings", h.servings)
}

// CalculationRoutes are the engine endpoints (verified users).
func (h Handler) CalculationRoutes(r chi.Router) {
	r.Post("/nutrition/calculate", h.calculate)
	r.Post("/recipes/calculate", h.recipe)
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

func queryFrom(r *http.Request) (Query, error) {
	q := r.URL.Query()
	limit, _ := strconv.Atoi(q.Get("limit"))
	var ids []uuid.UUID
	for _, s := range splitCSV(q.Get("ids")) {
		id, err := uuid.Parse(s)
		if err != nil {
			return Query{}, httpx.Validation(map[string]string{"ids": "must be a comma-separated list of ids"})
		}
		ids = append(ids, id)
	}
	if len(ids) > 100 {
		return Query{}, httpx.Validation(map[string]string{"ids": "at most 100 ids"})
	}
	return Query{
		Q: q.Get("q"), Category: q.Get("category"), FoodType: q.Get("food_type"), Cuisine: q.Get("cuisine"), Country: q.Get("country"),
		Diet: q.Get("diet"), Ingredient: q.Get("ingredient"), Verification: q.Get("verification"),
		ExcludeAllergens: splitCSV(q.Get("exclude_allergens")), IDs: ids, WithNutritionOnly: q.Get("has_nutrition") == "true",
		Sort: q.Get("sort"), Limit: limit, Cursor: q.Get("cursor"),
	}, nil
}

func (h Handler) list(w http.ResponseWriter, r *http.Request) {
	in, err := queryFrom(r)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	page, err := h.S.List(r.Context(), in)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, page)
}

func (h Handler) search(w http.ResponseWriter, r *http.Request) {
	in, err := queryFrom(r)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	page, err := h.S.Search(r.Context(), middleware.MustUserID(r.Context()), in)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, page)
}

func (h Handler) recent(w http.ResponseWriter, r *http.Request) {
	out, err := h.S.Recent(r.Context(), middleware.MustUserID(r.Context()))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

func (h Handler) clearRecent(w http.ResponseWriter, r *http.Request) {
	if err := h.S.ClearRecent(r.Context(), middleware.MustUserID(r.Context())); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h Handler) popular(w http.ResponseWriter, r *http.Request) {
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	out, err := h.S.Popular(r.Context(), limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

func (h Handler) categories(w http.ResponseWriter, r *http.Request) {
	c, err := h.S.Categories(r.Context())
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, c)
}

func foodID(r *http.Request) (uuid.UUID, bool) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	return id, err == nil
}

func (h Handler) get(w http.ResponseWriter, r *http.Request) {
	id, ok := foodID(r)
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	f, err := h.S.Detail(r.Context(), id, false)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, f)
}

func (h Handler) servings(w http.ResponseWriter, r *http.Request) {
	id, ok := foodID(r)
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	out, err := h.S.Servings(r.Context(), id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

// nutrition: ?quantity=&unit= or ?serving_id=&quantity= (quantity defaults to 1 serving); no params → default serving.
func (h Handler) nutrition(w http.ResponseWriter, r *http.Request) {
	id, ok := foodID(r)
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	q := r.URL.Query()
	it := nutrition.Item{Unit: strings.ToLower(q.Get("unit"))}
	if s := q.Get("quantity"); s != "" {
		v, err := strconv.ParseFloat(s, 64)
		if err != nil || v <= 0 {
			httpx.Fail(w, r, httpx.Validation(map[string]string{"quantity": "must be a number greater than 0"}))
			return
		}
		it.Quantity = v
	}
	if s := q.Get("serving_id"); s != "" {
		sid, err := uuid.Parse(s)
		if err != nil {
			httpx.Fail(w, r, httpx.Validation(map[string]string{"serving_id": "is invalid"}))
			return
		}
		it.ServingID = &sid
		if it.Quantity == 0 {
			it.Quantity = 1
		}
	}
	if it.Quantity == 0 && (it.Unit != "" || it.ServingID != nil) {
		httpx.Fail(w, r, httpx.Validation(map[string]string{"quantity": "is required with unit"}))
		return
	}
	if it.Quantity > 0 && it.Unit == "" && it.ServingID == nil {
		it.Unit = "g"
	}
	out, err := h.S.FoodNutrition(r.Context(), id, it)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

type calculateBody struct {
	Items []nutrition.Item `json:"items"`
}

func (h Handler) calculate(w http.ResponseWriter, r *http.Request) {
	var b calculateBody
	if err := httpx.Decode(w, r, &b); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.Calculate(r.Context(), b.Items)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

func (h Handler) recipe(w http.ResponseWriter, r *http.Request) {
	var b nutrition.RecipeInput
	if err := httpx.Decode(w, r, &b); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out, err := h.S.CalculateRecipe(r.Context(), b)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}
