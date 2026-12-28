package foods

import (
	"context"
	"encoding/json"
	"net/http"
	"regexp"

	"github.com/go-chi/chi/v5"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

// Category is one node of the food category tree. Count includes foods in every descendant category.
type Category struct {
	Slug        string  `json:"slug"`
	Name        string  `json:"name"`
	Parent      *string `json:"parent"`
	SortOrder   int32   `json:"sort_order"`
	Description string  `json:"description"`
	ImageURL    *string `json:"image_url"`
	IsActive    bool    `json:"is_active"`
	Count       int32   `json:"count"`
}

// CategoryDetail is a category with its path from the top level and its direct subcategories.
type CategoryDetail struct {
	Category
	Path          []Named    `json:"path"`
	Subcategories []Category `json:"subcategories"`
}

var categorySlugRe = regexp.MustCompile(`^[a-z0-9]+(_[a-z0-9]+)*$`)

func categoryOut(r db.ListFoodCategoriesRow) Category {
	return Category{Slug: r.Slug, Name: r.Name, Parent: r.ParentSlug, SortOrder: r.SortOrder, Description: r.Description,
		ImageURL: r.ImageUrl, IsActive: r.IsActive, Count: r.Count}
}

// Categories lists the tree in display order. Public callers only see active categories.
func (s Service) Categories(ctx context.Context, includeInactive bool) ([]Category, error) {
	rows, err := s.Q.ListFoodCategories(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]Category, 0, len(rows))
	for _, r := range rows {
		if r.IsActive || includeInactive {
			out = append(out, categoryOut(r))
		}
	}
	return out, nil
}

// Category returns one category with its breadcrumb path and direct children.
func (s Service) Category(ctx context.Context, slug string, includeInactive bool) (CategoryDetail, error) {
	all, err := s.Categories(ctx, includeInactive)
	if err != nil {
		return CategoryDetail{}, err
	}
	bySlug := make(map[string]Category, len(all))
	for _, c := range all {
		bySlug[c.Slug] = c
	}
	c, ok := bySlug[slug]
	if !ok {
		return CategoryDetail{}, httpx.ErrNotFound
	}
	d := CategoryDetail{Category: c, Path: []Named{}, Subcategories: []Category{}}
	for cur, seen := &c, 0; cur != nil && seen < 20; seen++ {
		d.Path = append([]Named{{Slug: cur.Slug, Name: cur.Name}}, d.Path...)
		if cur.Parent == nil {
			break
		}
		p, ok := bySlug[*cur.Parent]
		if !ok {
			break
		}
		cur = &p
	}
	for _, x := range all {
		if x.Parent != nil && *x.Parent == slug {
			d.Subcategories = append(d.Subcategories, x)
		}
	}
	return d, nil
}

type categoryBody struct {
	Slug        string  `json:"slug"`
	Name        *string `json:"name"`
	Parent      *string `json:"parent"`
	SortOrder   *int32  `json:"sort_order"`
	Description *string `json:"description"`
	ImageURL    *string `json:"image_url"`
	IsActive    *bool   `json:"is_active"`
	// ClearParent moves the category to the top level on PATCH (a null parent cannot be told apart from "omitted").
	ClearParent bool `json:"clear_parent"`
}

func validateCategory(v *httpx.Validator, name string, img *string, desc string, sort int32) {
	v.Check(name != "", "name", "is required")
	v.Check(len(desc) <= 500, "description", "must be at most 500 characters")
	v.Check(sort >= 0 && sort <= 10000, "sort_order", "must be between 0 and 10000")
	if img != nil {
		v.Check(len(*img) > 8 && (*img)[:8] == "https://" && len(*img) <= 500, "image_url", "must be an https URL")
	}
}

func (h AdminHandler) categoryList(w http.ResponseWriter, r *http.Request) {
	out, err := h.S.Categories(r.Context(), true)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

func (h AdminHandler) categoryCreate(w http.ResponseWriter, r *http.Request) {
	var b categoryBody
	if err := httpx.Decode(w, r, &b); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	name, desc := "", ""
	if b.Name != nil {
		name = httpx.CleanText(*b.Name, 120)
	}
	if b.Description != nil {
		desc = httpx.CleanText(*b.Description, 600)
	}
	var sort int32 = 100
	if b.SortOrder != nil {
		sort = *b.SortOrder
	}
	active := true
	if b.IsActive != nil {
		active = *b.IsActive
	}
	v := httpx.NewValidator()
	v.Check(categorySlugRe.MatchString(b.Slug) && len(b.Slug) <= 60, "slug", "must be lowercase words separated by underscores")
	validateCategory(v, name, b.ImageURL, desc, sort)
	if err := v.Err(); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	ctx := r.Context()
	actor := middleware.MustUserID(ctx)
	err := h.S.Tx.InTx(ctx, func(q *db.Queries) error {
		if _, err := q.GetFoodCategory(ctx, b.Slug); err == nil {
			return httpx.Validation(map[string]string{"slug": "a category with this slug already exists"})
		} else if !database.IsNotFound(err) {
			return err
		}
		if b.Parent != nil {
			p, err := q.GetFoodCategory(ctx, *b.Parent)
			if database.IsNotFound(err) {
				return httpx.Validation(map[string]string{"parent": "is not a known category"})
			} else if err != nil {
				return err
			}
			if !p.IsActive && active {
				return httpx.Validation(map[string]string{"parent": "is inactive; activate it first"})
			}
		}
		if _, err := q.InsertFoodCategory(ctx, db.InsertFoodCategoryParams{Slug: b.Slug, Name: name, ParentSlug: b.Parent, SortOrder: sort,
			Description: desc, ImageUrl: b.ImageURL, IsActive: active}); err != nil {
			return err
		}
		changes, _ := json.Marshal(b)
		return q.InsertFoodAudit(ctx, db.InsertFoodAuditParams{ActorUserID: &actor, Action: "create", Changes: changes, Entity: "category", EntityKey: &b.Slug})
	})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	d, err := h.S.Category(ctx, b.Slug, true)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, d)
}

// categoryPatch renames, moves, re-orders or (de)activates a category. Moving rejects cycles and refreshes the
// top-level category of every food underneath; deactivating is refused while active foods remain in the subtree.
func (h AdminHandler) categoryPatch(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	var b categoryBody
	if err := httpx.Decode(w, r, &b); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	ctx := r.Context()
	actor := middleware.MustUserID(ctx)
	err := h.S.Tx.InTx(ctx, func(q *db.Queries) error {
		cur, err := q.GetFoodCategory(ctx, slug)
		if database.IsNotFound(err) {
			return httpx.ErrNotFound
		} else if err != nil {
			return err
		}
		p := db.UpdateFoodCategoryParams{Slug: slug, Name: cur.Name, ParentSlug: cur.ParentSlug, SortOrder: cur.SortOrder,
			Description: cur.Description, ImageUrl: cur.ImageUrl, IsActive: cur.IsActive}
		if b.Name != nil {
			p.Name = httpx.CleanText(*b.Name, 120)
		}
		if b.Description != nil {
			p.Description = httpx.CleanText(*b.Description, 600)
		}
		if b.SortOrder != nil {
			p.SortOrder = *b.SortOrder
		}
		if b.ImageURL != nil {
			p.ImageUrl = b.ImageURL
			if *b.ImageURL == "" {
				p.ImageUrl = nil
			}
		}
		if b.IsActive != nil {
			p.IsActive = *b.IsActive
		}
		moved := false
		if b.ClearParent {
			moved = cur.ParentSlug != nil
			p.ParentSlug = nil
		} else if b.Parent != nil && (cur.ParentSlug == nil || *cur.ParentSlug != *b.Parent) {
			moved = true
			p.ParentSlug = b.Parent
		}
		v := httpx.NewValidator()
		validateCategory(v, p.Name, p.ImageUrl, p.Description, p.SortOrder)
		if err := v.Err(); err != nil {
			return err
		}
		if moved && p.ParentSlug != nil {
			parent, err := q.GetFoodCategory(ctx, *p.ParentSlug)
			if database.IsNotFound(err) {
				return httpx.Validation(map[string]string{"parent": "is not a known category"})
			} else if err != nil {
				return err
			}
			if !parent.IsActive && p.IsActive {
				return httpx.Validation(map[string]string{"parent": "is inactive; activate it first"})
			}
			sub, err := q.CategoryDescendants(ctx, slug)
			if err != nil {
				return err
			}
			for _, s := range sub {
				if s == *p.ParentSlug {
					return httpx.Validation(map[string]string{"parent": "cannot be this category or one of its subcategories"})
				}
			}
		}
		if cur.IsActive && !p.IsActive {
			n, err := q.CountActiveFoodsInTree(ctx, slug)
			if err != nil {
				return err
			}
			if n > 0 {
				return httpx.Validation(map[string]string{"is_active": "move or archive the active foods in this category (and its subcategories) first"})
			}
		}
		if _, err := q.UpdateFoodCategory(ctx, p); err != nil {
			return err
		}
		if moved {
			if err := q.RefreshRootCategories(ctx, slug); err != nil {
				return err
			}
		}
		changes, _ := json.Marshal(b)
		return q.InsertFoodAudit(ctx, db.InsertFoodAuditParams{ActorUserID: &actor, Action: "update", Changes: changes, Entity: "category", EntityKey: &slug})
	})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	d, err := h.S.Category(ctx, slug, true)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, d)
}
