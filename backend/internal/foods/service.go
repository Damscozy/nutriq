package foods

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"strings"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
)

type Query struct {
	Q                string
	Category         string
	Diet             string
	Country          string
	ExcludeAllergens []string
	IDs              []uuid.UUID
	Limit            int
	Cursor           string
}

type Page struct {
	Items      []Food  `json:"items"`
	NextCursor *string `json:"next_cursor"`
}

type Category struct {
	Slug  string `json:"slug"`
	Name  string `json:"name"`
	Count int32  `json:"count"`
}

type Service struct{ Q *db.Queries }

type cursor struct {
	Name string    `json:"n"`
	ID   uuid.UUID `json:"i"`
}

func strPtr(s string) *string {
	if s = strings.TrimSpace(s); s == "" {
		return nil
	}
	return &s
}

func (s Service) Search(ctx context.Context, in Query) (Page, error) {
	if in.Limit <= 0 || in.Limit > 50 {
		in.Limit = 20
	}
	p := db.SearchFoodsParams{
		Q: strPtr(httpx.CleanText(in.Q, 80)), Category: strPtr(in.Category), Diet: strPtr(in.Diet), Country: strPtr(strings.ToUpper(in.Country)),
		ExcludeAllergens: in.ExcludeAllergens, Ids: in.IDs, Lim: int32(in.Limit + 1),
	}
	if p.ExcludeAllergens == nil {
		p.ExcludeAllergens = []string{}
	}
	if p.Ids == nil {
		p.Ids = []uuid.UUID{}
	}
	if in.Cursor != "" {
		raw, err := base64.RawURLEncoding.DecodeString(in.Cursor)
		var c cursor
		if err != nil || json.Unmarshal(raw, &c) != nil {
			return Page{}, httpx.Validation(map[string]string{"cursor": "is invalid"})
		}
		p.AfterName, p.AfterID = &c.Name, &c.ID
	}
	rows, err := s.Q.SearchFoods(ctx, p)
	if err != nil {
		return Page{}, err
	}
	page := Page{Items: make([]Food, 0, len(rows))}
	if len(rows) > in.Limit {
		last := rows[in.Limit-1]
		raw, _ := json.Marshal(cursor{Name: last.Name, ID: last.ID})
		next := base64.RawURLEncoding.EncodeToString(raw)
		page.NextCursor = &next
		rows = rows[:in.Limit]
	}
	for _, r := range rows {
		page.Items = append(page.Items, ToFood(r))
	}
	return page, nil
}

func (s Service) Get(ctx context.Context, id uuid.UUID) (Food, error) {
	f, err := s.Q.GetFood(ctx, id)
	if err != nil {
		if database.IsNotFound(err) {
			return Food{}, httpx.ErrNotFound
		}
		return Food{}, err
	}
	return ToFood(f), nil
}

// GetMany returns raw catalogue rows keyed by id (used by planning and validation).
func (s Service) GetMany(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]db.Food, error) {
	rows, err := s.Q.GetFoodsByIDs(ctx, ids)
	if err != nil {
		return nil, err
	}
	out := make(map[uuid.UUID]db.Food, len(rows))
	for _, r := range rows {
		out[r.ID] = r
	}
	return out, nil
}

func (s Service) Categories(ctx context.Context) ([]Category, error) {
	rows, err := s.Q.FoodCategories(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]Category, 0, len(rows))
	for _, r := range rows {
		out = append(out, Category{Slug: r.Category, Name: CategoryName(r.Category), Count: r.Count})
	}
	return out, nil
}
