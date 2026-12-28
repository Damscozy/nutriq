// Package preferences owns favourite/disliked foods, excluded ingredients and intolerances. Allergies and dietary
// restrictions live in the profile (structured tables, see profiles); food categories and cuisines too.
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
	Intolerances        []string    `json:"intolerances"`
}

type Preferences struct {
	Input
	UpdatedAt time.Time `json:"updated_at"`
}

// FromRow builds the response; favourites live in user_favourite_foods and are passed in separately.
func FromRow(p db.Preference, favourites []uuid.UUID) Preferences {
	if favourites == nil {
		favourites = []uuid.UUID{}
	}
	return Preferences{Input: Input{
		FavouriteFoodIDs: favourites, DislikedFoodIDs: p.DislikedFoodIds, ExcludedIngredients: p.ExcludedIngredients,
		Intolerances: p.Intolerances,
	}, UpdatedAt: p.UpdatedAt.UTC()}
}

// SetFavourites replaces a user's favourite foods (used by PUT /preferences and onboarding).
func SetFavourites(ctx context.Context, q *db.Queries, userID uuid.UUID, ids []uuid.UUID) error {
	if err := q.ClearFavouriteFoods(ctx, userID); err != nil {
		return err
	}
	for _, id := range ids {
		if _, err := q.AddFavouriteFood(ctx, db.AddFavouriteFoodParams{UserID: userID, FoodID: id}); err != nil {
			return err
		}
	}
	return nil
}

func empty() Preferences {
	return Preferences{Input: Input{FavouriteFoodIDs: []uuid.UUID{}, DislikedFoodIDs: []uuid.UUID{}, ExcludedIngredients: []string{},
		Intolerances: []string{}}}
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
	in.Intolerances = httpx.CleanTokens(in.Intolerances, 40, 30)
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
	return !eq(a.Intolerances, b.Intolerances) || !eq(a.ExcludedIngredients, b.ExcludedIngredients)
}

func (in Input) Params(userID uuid.UUID) db.UpsertPreferencesParams {
	return db.UpsertPreferencesParams{UserID: userID, DislikedFoodIds: in.DislikedFoodIDs,
		ExcludedIngredients: in.ExcludedIngredients, Intolerances: in.Intolerances}
}

type Service struct {
	Q  *db.Queries
	Tx database.TxRunner
}

func (s Service) Get(ctx context.Context, userID uuid.UUID) (Preferences, error) {
	favs, err := s.Q.ListFavouriteFoodIDs(ctx, userID)
	if err != nil {
		return Preferences{}, err
	}
	p, err := s.Q.GetPreferences(ctx, userID)
	if err != nil {
		if database.IsNotFound(err) {
			out := empty()
			out.FavouriteFoodIDs = append(out.FavouriteFoodIDs, favs...)
			return out, nil
		}
		return Preferences{}, err
	}
	return FromRow(p, favs), nil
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
		if err := SetFavourites(ctx, q, userID, in.FavouriteFoodIDs); err != nil {
			return err
		}
		res.Preferences = FromRow(row, in.FavouriteFoodIDs)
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
