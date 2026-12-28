package foods

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

// MaxFavourites caps a user's favourite foods.
const MaxFavourites = 200

// FavouriteRoutes are the signed-in user's own favourites. The user always comes from the access token, so one
// user can never read or change another user's favourites.
func (h Handler) FavouriteRoutes(r chi.Router) {
	r.Get("/users/me/favourites/foods", h.favourites)
	r.Post("/users/me/favourites/foods/{foodId}", h.favouriteAdd)
	r.Delete("/users/me/favourites/foods/{foodId}", h.favouriteRemove)
}

type FavouriteFood struct {
	Food
	FavouritedAt time.Time `json:"favourited_at"`
}

type FavouritePage struct {
	Items      []FavouriteFood `json:"items"`
	NextCursor *string         `json:"next_cursor"`
	Total      int             `json:"total"`
}

func (h Handler) favourites(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := middleware.MustUserID(ctx)
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 || limit > 50 {
		limit = 20
	}
	off := 0
	if c := r.URL.Query().Get("cursor"); c != "" {
		raw, err := base64.RawURLEncoding.DecodeString(c)
		var cur cursor
		if err != nil || json.Unmarshal(raw, &cur) != nil || cur.Offset < 0 || cur.Offset > MaxFavourites {
			httpx.Fail(w, r, httpx.Validation(map[string]string{"cursor": "is invalid"}))
			return
		}
		off = cur.Offset
	}
	rows, err := h.S.Q.ListFavouriteFoods(ctx, db.ListFavouriteFoodsParams{UserID: userID, Limit: int32(limit + 1), Offset: int32(off)})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out := FavouritePage{Items: []FavouriteFood{}}
	if len(rows) > 0 {
		out.Total = int(rows[0].Total)
	}
	if len(rows) > limit {
		raw, _ := json.Marshal(cursor{Offset: off + limit})
		next := base64.RawURLEncoding.EncodeToString(raw)
		out.NextCursor = &next
		rows = rows[:limit]
	}
	ids := make([]uuid.UUID, len(rows))
	for i, row := range rows {
		ids[i] = row.ID
	}
	fs, err := h.S.Q.GetFoodsByIDs(ctx, ids)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	byID := map[uuid.UUID]db.Food{}
	for _, f := range fs {
		byID[f.ID] = f
	}
	names, err := h.S.categoryNames(ctx)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	ordered := make([]db.Food, 0, len(rows))
	items := make([]Food, 0, len(rows))
	for _, row := range rows {
		if f, ok := byID[row.ID]; ok {
			ordered = append(ordered, f)
			items = append(items, ToFood(f, names))
		}
	}
	if err := h.S.personalise(ctx, userID, ordered, items); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	for i, f := range items {
		out.Items = append(out.Items, FavouriteFood{Food: f, FavouritedAt: rows[i].FavouritedAt.UTC()})
	}
	httpx.JSON(w, http.StatusOK, out)
}

func favouriteFoodID(r *http.Request) (uuid.UUID, bool) {
	id, err := uuid.Parse(chi.URLParam(r, "foodId"))
	return id, err == nil
}

func (h Handler) favouriteAdd(w http.ResponseWriter, r *http.Request) {
	id, ok := favouriteFoodID(r)
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	ctx := r.Context()
	userID := middleware.MustUserID(ctx)
	err := h.S.Tx.InTx(ctx, func(q *db.Queries) error {
		f, err := q.GetFood(ctx, id)
		if database.IsNotFound(err) || (err == nil && f.Status != "active") {
			return httpx.ErrNotFound
		} else if err != nil {
			return err
		}
		n, err := q.CountFavouriteFoods(ctx, userID)
		if err != nil {
			return err
		}
		fav, err := q.IsFavouriteFood(ctx, db.IsFavouriteFoodParams{UserID: userID, FoodID: id})
		if err != nil {
			return err
		}
		if !fav && n >= MaxFavourites {
			return httpx.Validation(map[string]string{"food_id": "you can keep up to 200 favourite foods; remove one first"})
		}
		_, err = q.AddFavouriteFood(ctx, db.AddFavouriteFoodParams{UserID: userID, FoodID: id})
		return err
	})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"food_id": id, "is_favourite": true})
}

// favouriteRemove is idempotent: removing a food that is not a favourite still succeeds.
func (h Handler) favouriteRemove(w http.ResponseWriter, r *http.Request) {
	id, ok := favouriteFoodID(r)
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	ctx := r.Context()
	if _, err := h.S.Q.RemoveFavouriteFood(ctx, db.RemoveFavouriteFoodParams{UserID: middleware.MustUserID(ctx), FoodID: id}); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}
