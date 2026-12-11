// Package preferences owns food likes/dislikes, exclusions, allergies, intolerances and cuisines.
// Changing a critical restriction flags existing meal plans for revalidation.
package preferences

import (
	"context"
	"net/http"
	"slices"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

type Input struct {
	FavouriteFoodIDs    []uuid.UUID `json:"favourite_food_ids"`
	DislikedFoodIDs     []uuid.UUID `json:"disliked_food_ids"`
	ExcludedIngredients []string    `json:"excluded_ingredients"`
	Allergies           []string    `json:"allergies"`
	Intolerances        []string    `json:"intolerances"`
	PreferredCuisines   []string    `json:"preferred_cuisines"`
}

type Preferences struct {
	Input
	UpdatedAt time.Time `json:"updated_at"`
}

// CanonicalAllergens are matched against foods.allergens; free text allergies are matched against ingredients.
var CanonicalAllergens = []string{"peanut", "tree_nut", "egg", "milk", "fish", "shellfish", "soy", "wheat_gluten", "sesame"}

func FromRow(p db.Preference) Preferences {
	return Preferences{Input: Input{
		FavouriteFoodIDs: p.FavouriteFoodIds, DislikedFoodIDs: p.DislikedFoodIds, ExcludedIngredients: p.ExcludedIngredients,
		Allergies: p.Allergies, Intolerances: p.Intolerances, PreferredCuisines: p.PreferredCuisines,
	}, UpdatedAt: p.UpdatedAt.UTC()}
}

func empty() Preferences {
	return Preferences{Input: Input{FavouriteFoodIDs: []uuid.UUID{}, DislikedFoodIDs: []uuid.UUID{}, ExcludedIngredients: []string{},
		Allergies: []string{}, Intolerances: []string{}, PreferredCuisines: []string{}}}
}

func dedupeIDs(in []uuid.UUID, max int) []uuid.UUID {
	out := []uuid.UUID{}
	for _, id := range in {
		if !slices.Contains(out, id) {
			out = append(out, id)
		}
		if len(out) == max {
			break
		}
	}
	return out
}

// Normalise cleans token lists and de-duplicates ids.
func (in *Input) Normalise() {
	in.FavouriteFoodIDs = dedupeIDs(in.FavouriteFoodIDs, 100)
	in.DislikedFoodIDs = dedupeIDs(in.DislikedFoodIDs, 100)
	in.ExcludedIngredients = httpx.CleanTokens(in.ExcludedIngredients, 40, 50)
	in.Allergies = httpx.CleanTokens(in.Allergies, 40, 30)
	in.Intolerances = httpx.CleanTokens(in.Intolerances, 40, 30)
	in.PreferredCuisines = httpx.CleanTokens(in.PreferredCuisines, 40, 20)
}

// Validate checks referenced food ids exist and a food is not both favourite and disliked.
func Validate(ctx context.Context, q *db.Queries, in Input, v *httpx.Validator, prefix string) error {
	ids := append(slices.Clone(in.FavouriteFoodIDs), in.DislikedFoodIDs...)
	if len(ids) > 0 {
		rows, err := q.GetFoodsByIDs(ctx, ids)
		if err != nil {
			return err
		}
		known := map[uuid.UUID]bool{}
		for _, r := range rows {
			known[r.ID] = true
		}
		for _, id := range in.FavouriteFoodIDs {
			v.Check(known[id], prefix+"favourite_food_ids", "contains an unknown food")
		}
		for _, id := range in.DislikedFoodIDs {
			v.Check(known[id], prefix+"disliked_food_ids", "contains an unknown food")
		}
	}
	for _, id := range in.FavouriteFoodIDs {
		v.Check(!slices.Contains(in.DislikedFoodIDs, id), prefix+"disliked_food_ids", "a food cannot be both a favourite and disliked")
	}
	return nil
}

// RestrictionsChanged reports whether a critical (safety) restriction changed.
func RestrictionsChanged(a, b Input) bool {
	eq := func(x, y []string) bool {
		x, y = slices.Clone(x), slices.Clone(y)
		slices.Sort(x)
		slices.Sort(y)
		return slices.Equal(x, y)
	}
	return !eq(a.Allergies, b.Allergies) || !eq(a.Intolerances, b.Intolerances) || !eq(a.ExcludedIngredients, b.ExcludedIngredients)
}

func (in Input) Params(userID uuid.UUID) db.UpsertPreferencesParams {
	return db.UpsertPreferencesParams{UserID: userID, FavouriteFoodIds: in.FavouriteFoodIDs, DislikedFoodIds: in.DislikedFoodIDs,
		ExcludedIngredients: in.ExcludedIngredients, Allergies: in.Allergies, Intolerances: in.Intolerances, PreferredCuisines: in.PreferredCuisines}
}

type Service struct {
	Q  *db.Queries
	Tx database.TxRunner
}

func (s Service) Get(ctx context.Context, userID uuid.UUID) (Preferences, error) {
	p, err := s.Q.GetPreferences(ctx, userID)
	if err != nil {
		if database.IsNotFound(err) {
			return empty(), nil
		}
		return Preferences{}, err
	}
	return FromRow(p), nil
}

type UpdateResult struct {
	Preferences  Preferences `json:"preferences"`
	PlansFlagged []uuid.UUID `json:"plans_flagged"`
}

func (s Service) Put(ctx context.Context, userID uuid.UUID, in Input) (UpdateResult, error) {
	in.Normalise()
	v := httpx.NewValidator()
	if err := Validate(ctx, s.Q, in, v, ""); err != nil {
		return UpdateResult{}, err
	}
	if err := v.Err(); err != nil {
		return UpdateResult{}, err
	}
	current, err := s.Get(ctx, userID)
	if err != nil {
		return UpdateResult{}, err
	}
	res := UpdateResult{PlansFlagged: []uuid.UUID{}}
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		row, err := q.UpsertPreferences(ctx, in.Params(userID))
		if err != nil {
			return err
		}
		res.Preferences = FromRow(row)
		if RestrictionsChanged(current.Input, in) {
			ids, err := q.FlagPlansForRevalidation(ctx, userID)
			if err != nil {
				return err
			}
			res.PlansFlagged = append(res.PlansFlagged, ids...)
		}
		return nil
	})
	return res, err
}

// AddExclusion appends an excluded ingredient (used by the AI exclude_food tool via the same service path).
func (s Service) AddExclusion(ctx context.Context, userID uuid.UUID, ingredient string) (UpdateResult, error) {
	cur, err := s.Get(ctx, userID)
	if err != nil {
		return UpdateResult{}, err
	}
	in := cur.Input
	in.ExcludedIngredients = append(slices.Clone(in.ExcludedIngredients), ingredient)
	return s.Put(ctx, userID, in)
}

type Handler struct{ S Service }

func (h Handler) Routes(r chi.Router) {
	r.Get("/preferences", h.get)
	r.Put("/preferences", h.put)
}

func (h Handler) get(w http.ResponseWriter, r *http.Request) {
	p, err := h.S.Get(r.Context(), middleware.MustUserID(r.Context()))
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, p)
}

func (h Handler) put(w http.ResponseWriter, r *http.Request) {
	var in Input
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	res, err := h.S.Put(r.Context(), middleware.MustUserID(r.Context()), in)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}
