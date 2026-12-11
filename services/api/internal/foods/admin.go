package foods

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
	"github.com/nutriq/backend/internal/nutrition"
)

// CatalogueRoles may manage the food catalogue. Phase 9 replaces this with the admin dashboard's own RBAC.
var CatalogueRoles = []string{"admin", "nutrition_data_manager"}

// RequireRole checks the caller's role in the database on every request (never from the token), so revoking a
// role takes effect immediately.
func RequireRole(q *db.Queries, roles ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			role, err := q.GetUserRole(r.Context(), middleware.MustUserID(r.Context()))
			if err != nil {
				if database.IsNotFound(err) {
					httpx.Fail(w, r, httpx.ErrForbidden)
					return
				}
				httpx.Fail(w, r, err)
				return
			}
			if !slices.Contains(roles, role) {
				httpx.Fail(w, r, httpx.ErrForbidden)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

type AdminHandler struct{ S Service }

func (h AdminHandler) Routes(r chi.Router) {
	r.Get("/admin/catalogue/lookups", h.lookups)
	r.Get("/admin/foods", h.list)
	r.Post("/admin/foods", h.create)
	r.Get("/admin/foods/{id}", h.get)
	r.Put("/admin/foods/{id}", h.replace)
	r.Post("/admin/foods/{id}/archive", h.setStatus("archived"))
	r.Post("/admin/foods/{id}/restore", h.setStatus("active"))
	r.Post("/admin/foods/{id}/review", h.review)
	r.Get("/admin/foods/{id}/audit", h.audit)
	r.Get("/admin/food-data-sources", h.sourcesList)
	r.Post("/admin/food-data-sources", h.sourceCreate)
}

type Lookup struct {
	Categories         []Category              `json:"categories"`
	PreparationMethods []Named                 `json:"preparation_methods"`
	Nutrients          []nutrition.NutrientDef `json:"nutrients"`
	Sources            []DataSourceOut         `json:"data_sources"`
	ServingUnits       []string                `json:"serving_units"`
	Allergens          []string                `json:"allergens"`
	FoodTypes          []string                `json:"food_types"`
	MealRoles          []string                `json:"meal_roles"`
}

type DataSourceOut struct {
	ID        uuid.UUID `json:"id"`
	Slug      string    `json:"slug"`
	Name      string    `json:"name"`
	Kind      string    `json:"kind"`
	Publisher *string   `json:"publisher"`
	Version   *string   `json:"version"`
	URL       *string   `json:"url"`
	Licence   *string   `json:"licence"`
	Notes     *string   `json:"notes"`
}

func sourceOut(s db.FoodDataSource) DataSourceOut {
	return DataSourceOut{ID: s.ID, Slug: s.Slug, Name: s.Name, Kind: s.Kind, Publisher: s.Publisher, Version: s.Version, URL: s.Url, Licence: s.Licence, Notes: s.Notes}
}

func (h AdminHandler) lookups(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	cats, err := h.S.Categories(ctx)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	ms, err := h.S.Q.ListPreparationMethods(ctx)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	defs, err := NutrientDefsFromDB(ctx, h.S.Q)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	ss, err := h.S.Q.ListDataSources(ctx)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out := Lookup{Categories: cats, Nutrients: defs, ServingUnits: nutrition.ServingUnits(), Allergens: Allergens, FoodTypes: FoodTypes, MealRoles: MealRoles}
	for _, m := range ms {
		out.PreparationMethods = append(out.PreparationMethods, Named{Slug: m.Slug, Name: m.Name})
	}
	for _, s := range ss {
		out.Sources = append(out.Sources, sourceOut(s))
	}
	httpx.JSON(w, http.StatusOK, out)
}

func (h AdminHandler) list(w http.ResponseWriter, r *http.Request) {
	in, err := queryFrom(r)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	in.IncludeArchived = true
	page, err := h.S.List(r.Context(), in)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, page)
}

func (h AdminHandler) get(w http.ResponseWriter, r *http.Request) {
	id, ok := foodID(r)
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	d, err := h.S.Detail(r.Context(), id, true)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, d)
}

func (h AdminHandler) save(ctx context.Context, id *uuid.UUID, in FoodInput, action string) (FoodDetail, error) {
	in.Normalise()
	actor := middleware.MustUserID(ctx)
	var saved uuid.UUID
	err := h.S.Tx.InTx(ctx, func(q *db.Queries) error {
		l, err := LoadLookups(ctx, q)
		if err != nil {
			return err
		}
		if err := in.Validate(l); err != nil {
			return err
		}
		if id != nil {
			if _, err := q.GetFood(ctx, *id); err != nil {
				if database.IsNotFound(err) {
					return httpx.ErrNotFound
				}
				return err
			}
		}
		saved, err = Save(ctx, q, l, id, in, &actor, action)
		return err
	})
	if err != nil {
		return FoodDetail{}, err
	}
	return h.S.Detail(ctx, saved, true)
}

func (h AdminHandler) create(w http.ResponseWriter, r *http.Request) {
	var in FoodInput
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	d, err := h.save(r.Context(), nil, in, "create")
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, d)
}

func (h AdminHandler) replace(w http.ResponseWriter, r *http.Request) {
	id, ok := foodID(r)
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	var in FoodInput
	if err := httpx.Decode(w, r, &in); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	d, err := h.save(r.Context(), &id, in, "update")
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, d)
}

func (h AdminHandler) setStatus(status string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := foodID(r)
		if !ok {
			httpx.Fail(w, r, httpx.ErrNotFound)
			return
		}
		ctx := r.Context()
		actor := middleware.MustUserID(ctx)
		err := h.S.Tx.InTx(ctx, func(q *db.Queries) error {
			n, err := q.SetFoodStatus(ctx, db.SetFoodStatusParams{ID: id, Status: status})
			if err != nil {
				return err
			}
			if n == 0 {
				return httpx.ErrNotFound
			}
			changes, _ := json.Marshal(map[string]string{"status": status})
			return q.InsertFoodAudit(ctx, db.InsertFoodAuditParams{FoodID: id, ActorUserID: &actor, Action: "status", Changes: changes})
		})
		if err != nil {
			httpx.Fail(w, r, err)
			return
		}
		d, err := h.S.Detail(ctx, id, true)
		if err != nil {
			httpx.Fail(w, r, err)
			return
		}
		httpx.JSON(w, http.StatusOK, d)
	}
}

type reviewBody struct {
	VerificationStatus string  `json:"verification_status"`
	ReviewedAt         *string `json:"reviewed_at"`
	Notes              string  `json:"notes"`
}

// review records a professional review of a food's nutrient values. Estimates cannot become verified (the
// database enforces this too); to verify, replace them with measured or label values first.
func (h AdminHandler) review(w http.ResponseWriter, r *http.Request) {
	id, ok := foodID(r)
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	var b reviewBody
	if err := httpx.Decode(w, r, &b); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	v := httpx.NewValidator()
	v.Check(slices.Contains(VerificationStates, b.VerificationStatus), "verification_status", "is not a valid status")
	reviewed := time.Now().UTC().Truncate(24 * time.Hour)
	if b.ReviewedAt != nil {
		t, ok := httpx.ParseDate(*b.ReviewedAt)
		v.Check(ok && !t.After(time.Now()), "reviewed_at", "must be a past date (YYYY-MM-DD)")
		reviewed = t
	}
	if err := v.Err(); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	ctx := r.Context()
	actor := middleware.MustUserID(ctx)
	err := h.S.Tx.InTx(ctx, func(q *db.Queries) error {
		ns, err := q.ListFoodNutrients(ctx, []uuid.UUID{id})
		if err != nil {
			return err
		}
		if len(ns) == 0 {
			if _, err := q.GetFood(ctx, id); database.IsNotFound(err) {
				return httpx.ErrNotFound
			}
			return httpx.Validation(map[string]string{"verification_status": "this food has no nutrient values to review"})
		}
		if b.VerificationStatus == "verified" {
			for _, n := range ns {
				if n.Basis == "estimated" {
					return httpx.Validation(map[string]string{"verification_status": "estimated values cannot be marked verified; replace them with measured or label values first"})
				}
			}
		}
		if _, err := q.SetNutrientVerification(ctx, db.SetNutrientVerificationParams{FoodID: id, VerificationStatus: b.VerificationStatus, ReviewedAt: &reviewed}); err != nil {
			return err
		}
		if err := q.RefreshFoodSummary(ctx, id); err != nil {
			return err
		}
		changes, _ := json.Marshal(map[string]string{"verification_status": b.VerificationStatus, "reviewed_at": reviewed.Format("2006-01-02"), "notes": httpx.CleanText(b.Notes, 500)})
		return q.InsertFoodAudit(ctx, db.InsertFoodAuditParams{FoodID: id, ActorUserID: &actor, Action: "review", Changes: changes})
	})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	d, err := h.S.Detail(ctx, id, true)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, d)
}

type AuditEntry struct {
	ID          int64           `json:"id"`
	Action      string          `json:"action"`
	ActorUserID *uuid.UUID      `json:"actor_user_id"`
	Changes     json.RawMessage `json:"changes"`
	CreatedAt   time.Time       `json:"created_at"`
}

func (h AdminHandler) audit(w http.ResponseWriter, r *http.Request) {
	id, ok := foodID(r)
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	rows, err := h.S.Q.ListFoodAudit(r.Context(), id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out := make([]AuditEntry, 0, len(rows))
	for _, a := range rows {
		out = append(out, AuditEntry{ID: a.ID, Action: a.Action, ActorUserID: a.ActorUserID, Changes: a.Changes, CreatedAt: a.CreatedAt})
	}
	httpx.JSON(w, http.StatusOK, out)
}

func (h AdminHandler) sourcesList(w http.ResponseWriter, r *http.Request) {
	ss, err := h.S.Q.ListDataSources(r.Context())
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out := make([]DataSourceOut, 0, len(ss))
	for _, s := range ss {
		out = append(out, sourceOut(s))
	}
	httpx.JSON(w, http.StatusOK, out)
}

type sourceBody struct {
	Slug      string  `json:"slug"`
	Name      string  `json:"name"`
	Kind      string  `json:"kind"`
	Publisher *string `json:"publisher"`
	Version   *string `json:"version"`
	URL       *string `json:"url"`
	Licence   *string `json:"licence"`
	Notes     *string `json:"notes"`
}

var sourceKinds = []string{"composition_database", "food_label", "professional_review", "recipe_calculation", "estimate"}

func (h AdminHandler) sourceCreate(w http.ResponseWriter, r *http.Request) {
	var b sourceBody
	if err := httpx.Decode(w, r, &b); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	v := httpx.NewValidator()
	v.Check(slugRe.MatchString(b.Slug), "slug", "must be lowercase words separated by hyphens")
	v.Check(httpx.CleanText(b.Name, 200) != "", "name", "is required")
	v.Check(slices.Contains(sourceKinds, b.Kind), "kind", "is not a valid source kind")
	if b.URL != nil {
		v.Check(len(*b.URL) > 8 && (*b.URL)[:8] == "https://", "url", "must be an https URL")
	}
	if err := v.Err(); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	s, err := h.S.Q.UpsertDataSource(r.Context(), db.UpsertDataSourceParams{Slug: b.Slug, Name: httpx.CleanText(b.Name, 200), Kind: b.Kind,
		Publisher: b.Publisher, Version: b.Version, Url: b.URL, Licence: b.Licence, Notes: b.Notes})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, sourceOut(s))
}
