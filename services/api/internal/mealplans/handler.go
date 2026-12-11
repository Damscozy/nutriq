package mealplans

import (
	"context"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
	"github.com/nutriq/backend/internal/profiles"
)

type Handler struct {
	S        Service
	Profiles profiles.Service
	// Gate checks subscription entitlements (subscriptions.Gate). Nil disables the checks (tests only).
	Gate EntitlementGate
}

// EntitlementGate is implemented by subscriptions.Gate; declared here to avoid an import cycle.
type EntitlementGate interface {
	Require(ctx context.Context, uid uuid.UUID, entitlement string) error
}

// EntAdvancedPlans gates AI-built plans, monthly plans and AI meal replacements.
const EntAdvancedPlans = "advanced_meal_plans"

func (h Handler) require(r *http.Request, ent string) error {
	if h.Gate == nil {
		return nil
	}
	return h.Gate.Require(r.Context(), middleware.MustUserID(r.Context()), ent)
}

func (h Handler) Routes(r chi.Router) {
	r.Get("/meal-plans", h.list)
	r.Get("/meal-plans/active", h.active)
	r.Post("/meal-plans/generate", h.generate)
	r.Get("/meal-plans/{id}", h.get)
	r.Delete("/meal-plans/{id}", h.delete)
	r.Post("/meal-plans/{id}/validate", h.validate)
	r.Post("/meal-plans/{id}/activate", h.activate)
	r.Post("/meal-plans/{id}/revalidate", h.revalidate)
	r.Post("/meal-plans/{id}/meals/{meal_id}/review", h.review)
	r.Post("/meal-plans/{id}/meals/{meal_id}/replace", h.replace)

	r.Get("/meals", h.meals)
	r.Get("/meals/favourites", h.favourites)
	r.Get("/meals/{meal_id}", h.meal)
	r.Patch("/meals/{meal_id}", h.patchMeal)
	r.Post("/meals/{meal_id}/complete", h.act("complete"))
	r.Post("/meals/{meal_id}/skip", h.act("skip"))
	r.Post("/meals/{meal_id}/reset", h.act("reset"))
	r.Get("/meals/{meal_id}/items/{item_id}/substitutes", h.substitutes)
	r.Post("/meals/{meal_id}/items/{item_id}/substitute", h.substitute)

	r.Get("/schedule", h.getSchedule)
	r.Put("/schedule", h.putSchedule)
	r.Get("/dashboard", h.dashboard)
}

// ids parses the named UUID path params; unparseable ids are reported as 404 (they cannot exist).
func ids(w http.ResponseWriter, r *http.Request, names ...string) ([]uuid.UUID, bool) {
	out := make([]uuid.UUID, len(names))
	for i, n := range names {
		id, err := uuid.Parse(chi.URLParam(r, n))
		if err != nil {
			httpx.Fail(w, r, httpx.ErrNotFound)
			return nil, false
		}
		out[i] = id
	}
	return out, true
}

func reply[T any](w http.ResponseWriter, r *http.Request, status int, v T, err error) {
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, status, v)
}

func (h Handler) list(w http.ResponseWriter, r *http.Request) {
	v, err := h.S.List(r.Context(), middleware.MustUserID(r.Context()), r.URL.Query().Get("status"))
	reply(w, r, http.StatusOK, v, err)
}

func (h Handler) active(w http.ResponseWriter, r *http.Request) {
	v, err := h.S.Active(r.Context(), middleware.MustUserID(r.Context()))
	reply(w, r, http.StatusOK, v, err)
}

func (h Handler) generate(w http.ResponseWriter, r *http.Request) {
	var req GenerateRequest
	if err := httpx.Decode(w, r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	// Monthly plans and AI-built plans are subscription features. With no AI provider configured the AI path
	// answers 503 AI_NOT_CONFIGURED from the service instead.
	wantsAI := (req.UseAI == nil || *req.UseAI) && h.S.AI != nil
	if req.Period == "monthly" || wantsAI {
		if err := h.require(r, EntAdvancedPlans); err != nil {
			httpx.Fail(w, r, err)
			return
		}
	}
	v, err := h.S.Generate(r.Context(), middleware.MustUserID(r.Context()), req)
	reply(w, r, http.StatusCreated, v, err)
}

func (h Handler) get(w http.ResponseWriter, r *http.Request) {
	id, ok := ids(w, r, "id")
	if !ok {
		return
	}
	v, err := h.S.Get(r.Context(), middleware.MustUserID(r.Context()), id[0])
	reply(w, r, http.StatusOK, v, err)
}

func (h Handler) delete(w http.ResponseWriter, r *http.Request) {
	id, ok := ids(w, r, "id")
	if !ok {
		return
	}
	if err := h.S.Delete(r.Context(), middleware.MustUserID(r.Context()), id[0]); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

func (h Handler) validate(w http.ResponseWriter, r *http.Request) {
	id, ok := ids(w, r, "id")
	if !ok {
		return
	}
	v, err := h.S.Validate(r.Context(), middleware.MustUserID(r.Context()), id[0])
	reply(w, r, http.StatusOK, v, err)
}

func (h Handler) activate(w http.ResponseWriter, r *http.Request) {
	id, ok := ids(w, r, "id")
	if !ok {
		return
	}
	v, err := h.S.Activate(r.Context(), middleware.MustUserID(r.Context()), id[0])
	reply(w, r, http.StatusOK, v, err)
}

func (h Handler) revalidate(w http.ResponseWriter, r *http.Request) {
	id, ok := ids(w, r, "id")
	if !ok {
		return
	}
	v, err := h.S.Revalidate(r.Context(), middleware.MustUserID(r.Context()), id[0])
	reply(w, r, http.StatusOK, v, err)
}

func (h Handler) review(w http.ResponseWriter, r *http.Request) {
	id, ok := ids(w, r, "id", "meal_id")
	if !ok {
		return
	}
	var body struct {
		Decision string `json:"decision"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	v, err := h.S.Review(r.Context(), middleware.MustUserID(r.Context()), id[0], id[1], body.Decision)
	reply(w, r, http.StatusOK, v, err)
}

func (h Handler) replace(w http.ResponseWriter, r *http.Request) {
	id, ok := ids(w, r, "id", "meal_id")
	if !ok {
		return
	}
	var body ReplaceRequest
	if r.ContentLength != 0 {
		if err := httpx.Decode(w, r, &body); err != nil {
			httpx.Fail(w, r, err)
			return
		}
	}
	if body.UseAI != nil && *body.UseAI && h.S.AI != nil {
		if err := h.require(r, EntAdvancedPlans); err != nil {
			httpx.Fail(w, r, err)
			return
		}
	}
	v, err := h.S.Replace(r.Context(), middleware.MustUserID(r.Context()), id[0], id[1], body)
	reply(w, r, http.StatusOK, v, err)
}

func (h Handler) meals(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	from, ok1 := httpx.ParseDate(q.Get("from"))
	to, ok2 := httpx.ParseDate(q.Get("to"))
	if !ok1 || !ok2 {
		httpx.Fail(w, r, httpx.Validation(map[string]string{"from": "from and to must be dates (YYYY-MM-DD)"}))
		return
	}
	v, err := h.S.MealsInRange(r.Context(), middleware.MustUserID(r.Context()), from, to)
	reply(w, r, http.StatusOK, v, err)
}

func (h Handler) favourites(w http.ResponseWriter, r *http.Request) {
	v, err := h.S.Favourites(r.Context(), middleware.MustUserID(r.Context()))
	reply(w, r, http.StatusOK, v, err)
}

func (h Handler) meal(w http.ResponseWriter, r *http.Request) {
	id, ok := ids(w, r, "meal_id")
	if !ok {
		return
	}
	v, err := h.S.Meal(r.Context(), middleware.MustUserID(r.Context()), id[0])
	reply(w, r, http.StatusOK, v, err)
}

func (h Handler) patchMeal(w http.ResponseWriter, r *http.Request) {
	id, ok := ids(w, r, "meal_id")
	if !ok {
		return
	}
	var body MealPatch
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	v, err := h.S.PatchMeal(r.Context(), middleware.MustUserID(r.Context()), id[0], body)
	reply(w, r, http.StatusOK, v, err)
}

func (h Handler) act(action string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := ids(w, r, "meal_id")
		if !ok {
			return
		}
		var body ActionRequest
		if err := httpx.Decode(w, r, &body); err != nil {
			httpx.Fail(w, r, err)
			return
		}
		v, err := h.S.Act(r.Context(), middleware.MustUserID(r.Context()), id[0], action, body)
		reply(w, r, http.StatusOK, v, err)
	}
}

func (h Handler) substitutes(w http.ResponseWriter, r *http.Request) {
	id, ok := ids(w, r, "meal_id", "item_id")
	if !ok {
		return
	}
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	v, err := h.S.Substitutes(r.Context(), middleware.MustUserID(r.Context()), id[0], id[1], limit)
	reply(w, r, http.StatusOK, v, err)
}

func (h Handler) substitute(w http.ResponseWriter, r *http.Request) {
	id, ok := ids(w, r, "meal_id", "item_id")
	if !ok {
		return
	}
	var body struct {
		FoodID uuid.UUID `json:"food_id"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	v, err := h.S.Substitute(r.Context(), middleware.MustUserID(r.Context()), id[0], id[1], body.FoodID)
	reply(w, r, http.StatusOK, v, err)
}

func (h Handler) getSchedule(w http.ResponseWriter, r *http.Request) {
	v, err := h.S.GetSchedule(r.Context(), h.Profiles, middleware.MustUserID(r.Context()))
	reply(w, r, http.StatusOK, v, err)
}

func (h Handler) putSchedule(w http.ResponseWriter, r *http.Request) {
	var body Schedule
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	v, err := h.S.PutSchedule(r.Context(), h.Profiles, middleware.MustUserID(r.Context()), body)
	reply(w, r, http.StatusOK, v, err)
}

func (h Handler) dashboard(w http.ResponseWriter, r *http.Request) {
	v, err := h.S.Dashboard(r.Context(), h.Profiles, middleware.MustUserID(r.Context()), r.URL.Query().Get("date"))
	reply(w, r, http.StatusOK, v, err)
}
