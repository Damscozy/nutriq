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
	r.Get("/admin/catalogue/quality", h.quality)
	r.Get("/admin/foods", h.list)
	r.Post("/admin/foods", h.create)
	r.Post("/admin/foods/import", h.importCreate)
	r.Get("/admin/food-imports", h.importList)
	r.Get("/admin/food-imports/{id}", h.importGet)
	r.Get("/admin/foods/{id}", h.get)
	r.Put("/admin/foods/{id}", h.replace)
	r.Patch("/admin/foods/{id}", h.patch)
	// DELETE archives: plans and favourites may reference the food, so records are never hard-deleted.
	r.Delete("/admin/foods/{id}", h.setStatus("archived"))
	r.Post("/admin/foods/{id}/archive", h.setStatus("archived"))
	r.Post("/admin/foods/{id}/restore", h.setStatus("active"))
	r.Post("/admin/foods/{id}/review", h.review)
	r.Get("/admin/foods/{id}/audit", h.audit)
	r.Post("/admin/foods/{id}/nutrients", h.nutrientUpsert)
	r.Patch("/admin/foods/{id}/nutrients/{code}", h.nutrientPatch)
	r.Delete("/admin/foods/{id}/nutrients/{code}", h.nutrientDelete)
	r.Post("/admin/foods/{id}/servings", h.servingAdd)
	r.Get("/admin/food-categories", h.categoryList)
	r.Post("/admin/food-categories", h.categoryCreate)
	r.Patch("/admin/food-categories/{slug}", h.categoryPatch)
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
	AllergenStates     []string                `json:"allergen_statuses"`
	FoodTypes          []string                `json:"food_types"`
	MealRoles          []string                `json:"meal_roles"`
	VerificationStates []string                `json:"verification_statuses"`
	Attributes         map[string]string       `json:"dietary_attributes"`
}

type DataSourceOut struct {
	ID          uuid.UUID `json:"id"`
	Slug        string    `json:"slug"`
	Name        string    `json:"name"`
	Kind        string    `json:"kind"`
	Publisher   *string   `json:"publisher"`
	Version     *string   `json:"version"`
	URL         *string   `json:"url"`
	Licence     *string   `json:"licence"`
	Attribution *string   `json:"attribution"`
	AccessDate  *string   `json:"access_date"`
	Notes       *string   `json:"notes"`
}

func sourceOut(s db.FoodDataSource) DataSourceOut {
	out := DataSourceOut{ID: s.ID, Slug: s.Slug, Name: s.Name, Kind: s.Kind, Publisher: s.Publisher, Version: s.Version, URL: s.Url,
		Licence: s.Licence, Attribution: s.Attribution, Notes: s.Notes}
	if s.AccessDate != nil {
		d := s.AccessDate.Format("2006-01-02")
		out.AccessDate = &d
	}
	return out
}

func (h AdminHandler) lookups(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	cats, err := h.S.Categories(ctx, true)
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
	out := Lookup{Categories: cats, Nutrients: defs, ServingUnits: nutrition.ServingUnits(), Allergens: Allergens, AllergenStates: AllergenStates,
		FoodTypes: FoodTypes, MealRoles: MealRoles, VerificationStates: VerificationStates, Attributes: AttributeNames}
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
			return audit(ctx, q, id, actor, "status", changes)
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
	v.Check(slices.Contains([]string{"verified", "unverified", "rejected"}, b.VerificationStatus), "verification_status", "must be verified, unverified or rejected")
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
		// Estimates stay "estimated" (with the review date) unless the reviewer rejects them.
		estStatus := "estimated"
		if b.VerificationStatus == "rejected" {
			estStatus = "rejected"
		}
		if _, err := q.SetEstimateReview(ctx, db.SetEstimateReviewParams{FoodID: id, VerificationStatus: estStatus, ReviewedAt: &reviewed}); err != nil {
			return err
		}
		if err := RefreshFood(ctx, q, id); err != nil {
			return err
		}
		changes, _ := json.Marshal(map[string]string{"verification_status": b.VerificationStatus, "reviewed_at": reviewed.Format("2006-01-02"), "notes": httpx.CleanText(b.Notes, 500)})
		return audit(ctx, q, id, actor, "review", changes)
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
	rows, err := h.S.Q.ListFoodAudit(r.Context(), &id)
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
	Slug        string  `json:"slug"`
	Name        string  `json:"name"`
	Kind        string  `json:"kind"`
	Publisher   *string `json:"publisher"`
	Version     *string `json:"version"`
	URL         *string `json:"url"`
	Licence     *string `json:"licence"`
	Attribution *string `json:"attribution"`
	AccessDate  *string `json:"access_date"`
	Notes       *string `json:"notes"`
}

var sourceKinds = []string{"composition_database", "research_database", "food_label", "professional_review", "recipe_calculation", "estimate"}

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
	// Licensing must be recorded before a dataset is used (only permitted data is imported).
	v.Check(b.Licence != nil && httpx.CleanText(*b.Licence, 300) != "", "licence", "is required: record the licence or permission that allows NutriQ to use this data")
	var access *time.Time
	if b.AccessDate != nil {
		t, ok := httpx.ParseDate(*b.AccessDate)
		v.Check(ok, "access_date", "must be a date (YYYY-MM-DD)")
		access = &t
	}
	if err := v.Err(); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	ctx := r.Context()
	actor := middleware.MustUserID(ctx)
	var s db.FoodDataSource
	err := h.S.Tx.InTx(ctx, func(q *db.Queries) error {
		var err error
		s, err = q.UpsertDataSource(ctx, db.UpsertDataSourceParams{Slug: b.Slug, Name: httpx.CleanText(b.Name, 200), Kind: b.Kind,
			Publisher: b.Publisher, Version: b.Version, Url: b.URL, Licence: b.Licence, Notes: b.Notes, Attribution: b.Attribution, AccessDate: access})
		if err != nil {
			return err
		}
		changes, _ := json.Marshal(b)
		return q.InsertFoodAudit(ctx, db.InsertFoodAuditParams{ActorUserID: &actor, Action: "upsert", Changes: changes, Entity: "data_source", EntityKey: &b.Slug})
	})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, sourceOut(s))
}

func audit(ctx context.Context, q *db.Queries, id uuid.UUID, actor uuid.UUID, action string, changes []byte) error {
	key := id.String()
	return q.InsertFoodAudit(ctx, db.InsertFoodAuditParams{FoodID: &id, ActorUserID: &actor, Action: action, Changes: changes, Entity: "food", EntityKey: &key})
}

// edit loads a food's full record, applies change, and saves it through the normal validation path.
func (h AdminHandler) edit(ctx context.Context, id uuid.UUID, action string, change func(in *FoodInput) error) (FoodDetail, error) {
	actor := middleware.MustUserID(ctx)
	err := h.S.Tx.InTx(ctx, func(q *db.Queries) error {
		in, err := LoadInput(ctx, q, id)
		if err != nil {
			if database.IsNotFound(err) {
				return httpx.ErrNotFound
			}
			return err
		}
		if err := change(&in); err != nil {
			return err
		}
		in.Normalise()
		l, err := LoadLookups(ctx, q)
		if err != nil {
			return err
		}
		if err := in.Validate(l); err != nil {
			return err
		}
		_, err = Save(ctx, q, l, &id, in, &actor, action)
		return err
	})
	if err != nil {
		return FoodDetail{}, err
	}
	return h.S.Detail(ctx, id, true)
}

// foodPatch lists the core fields PATCH may change; omitted fields keep their value.
type foodPatch struct {
	Slug              *string             `json:"slug"`
	Name              *string             `json:"name"`
	Translations      *[]TranslationInput `json:"translations"`
	Category          *string             `json:"category"`
	FoodType          *string             `json:"food_type"`
	Cuisine           *string             `json:"cuisine"`
	CountryCode       *string             `json:"country_code"`
	Region            *string             `json:"region"`
	PreparationMethod *string             `json:"preparation_method"`
	Description       *string             `json:"description"`
	AllergenStatus    *string             `json:"allergen_status"`
	Allergens         *[]AllergenInput    `json:"allergens"`
	DietaryAttributes *[]AttributeInput   `json:"dietary_attributes"`
	Ingredients       *[]IngredientInput  `json:"ingredients"`
	Images            *[]ImageInput       `json:"images"`
	MealRoles         *[]string           `json:"meal_roles"`
	Price             *PriceInput         `json:"price_estimate"`
	Status            *string             `json:"status"`
}

func (h AdminHandler) patch(w http.ResponseWriter, r *http.Request) {
	id, ok := foodID(r)
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	var p foodPatch
	if err := httpx.Decode(w, r, &p); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	d, err := h.edit(r.Context(), id, "patch", func(in *FoodInput) error {
		set := func(dst *string, v *string) {
			if v != nil {
				*dst = *v
			}
		}
		set(&in.Slug, p.Slug)
		set(&in.Name, p.Name)
		set(&in.Category, p.Category)
		set(&in.FoodType, p.FoodType)
		set(&in.Description, p.Description)
		set(&in.AllergenStatus, p.AllergenStatus)
		set(&in.Status, p.Status)
		if p.Cuisine != nil {
			in.Cuisine = p.Cuisine
		}
		if p.CountryCode != nil {
			in.CountryCode = p.CountryCode
		}
		if p.Region != nil {
			in.Region = p.Region
		}
		if p.PreparationMethod != nil {
			in.PreparationMethod = p.PreparationMethod
		}
		if p.Translations != nil {
			in.Translations = *p.Translations
		}
		if p.Allergens != nil {
			in.Allergens = *p.Allergens
		}
		if p.DietaryAttributes != nil {
			in.DietaryAttributes = *p.DietaryAttributes
		}
		if p.Ingredients != nil {
			in.Ingredients = *p.Ingredients
		}
		if p.Images != nil {
			in.Images = *p.Images
		}
		if p.MealRoles != nil {
			in.MealRoles = *p.MealRoles
		}
		if p.Price != nil {
			in.Price = p.Price
		}
		return nil
	})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, d)
}

// nutrientUpsert adds or replaces one nutrient value.
func (h AdminHandler) nutrientUpsert(w http.ResponseWriter, r *http.Request) {
	id, ok := foodID(r)
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	var n NutrientInput
	if err := httpx.Decode(w, r, &n); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	d, err := h.edit(r.Context(), id, "nutrient", func(in *FoodInput) error {
		in.Nutrients = slices.DeleteFunc(in.Nutrients, func(x NutrientInput) bool { return x.Code == n.Code })
		in.Nutrients = append(in.Nutrients, n)
		return nil
	})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, d)
}

type nutrientPatchBody struct {
	Amount             *float64 `json:"amount"`
	PerQuantity        *float64 `json:"per_quantity"`
	PerUnit            *string  `json:"per_unit"`
	Basis              *string  `json:"basis"`
	VerificationStatus *string  `json:"verification_status"`
	Source             *string  `json:"source"`
	SourceReference    *string  `json:"source_reference"`
	ReviewedAt         *string  `json:"reviewed_at"`
}

func (h AdminHandler) nutrientPatch(w http.ResponseWriter, r *http.Request) {
	id, ok := foodID(r)
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	code := chi.URLParam(r, "code")
	var p nutrientPatchBody
	if err := httpx.Decode(w, r, &p); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	d, err := h.edit(r.Context(), id, "nutrient", func(in *FoodInput) error {
		i := slices.IndexFunc(in.Nutrients, func(x NutrientInput) bool { return x.Code == code })
		if i < 0 {
			return httpx.ErrNotFound
		}
		n := &in.Nutrients[i]
		if p.Amount != nil {
			n.Amount = *p.Amount
		}
		if p.PerQuantity != nil {
			n.PerQuantity = *p.PerQuantity
		}
		if p.PerUnit != nil {
			n.PerUnit = *p.PerUnit
		}
		if p.Basis != nil {
			n.Basis = *p.Basis
		}
		if p.VerificationStatus != nil {
			n.VerificationStatus = *p.VerificationStatus
		}
		if p.Source != nil {
			n.Source = *p.Source
		}
		if p.SourceReference != nil {
			n.SourceReference = p.SourceReference
		}
		if p.ReviewedAt != nil {
			t, ok := httpx.ParseDate(*p.ReviewedAt)
			if !ok {
				return httpx.Validation(map[string]string{"reviewed_at": "must be a date (YYYY-MM-DD)"})
			}
			n.ReviewedAt = &t
		}
		return nil
	})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, d)
}

func (h AdminHandler) nutrientDelete(w http.ResponseWriter, r *http.Request) {
	id, ok := foodID(r)
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	code := chi.URLParam(r, "code")
	d, err := h.edit(r.Context(), id, "nutrient_delete", func(in *FoodInput) error {
		n := len(in.Nutrients)
		in.Nutrients = slices.DeleteFunc(in.Nutrients, func(x NutrientInput) bool { return x.Code == code })
		if len(in.Nutrients) == n {
			return httpx.ErrNotFound
		}
		return nil
	})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, d)
}

// servingAdd adds one food-specific serving (label must be new; is_default moves the default to it).
func (h AdminHandler) servingAdd(w http.ResponseWriter, r *http.Request) {
	id, ok := foodID(r)
	if !ok {
		httpx.Fail(w, r, httpx.ErrNotFound)
		return
	}
	var sv ServingInput
	if err := httpx.Decode(w, r, &sv); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	d, err := h.edit(r.Context(), id, "serving", func(in *FoodInput) error {
		if sv.IsDefault {
			for i := range in.Servings {
				in.Servings[i].IsDefault = false
			}
		}
		in.Servings = append(in.Servings, sv)
		return nil
	})
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, d)
}

// QualityReport summarises catalogue completeness for the admin data-quality view.
type QualityReport struct {
	Active              int32               `json:"active"`
	Verified            int32               `json:"verified"`
	Estimated           int32               `json:"estimated"`
	Unverified          int32               `json:"unverified"`
	Incomplete          int32               `json:"incomplete"`
	Rejected            int32               `json:"rejected"`
	AllergensIncomplete int32               `json:"allergens_incomplete"`
	Archived            int32               `json:"archived"`
	Issues              map[string][]string `json:"issues"`
}

func (h AdminHandler) quality(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	rep, err := h.S.Q.CatalogueQualityReport(ctx)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	issues, err := h.S.Q.ListQualityIssues(ctx)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out := QualityReport{Active: rep.Active, Verified: rep.Verified, Estimated: rep.Estimated, Unverified: rep.Unverified,
		Incomplete: rep.Incomplete, Rejected: rep.Rejected, AllergensIncomplete: rep.AllergensIncomplete, Archived: rep.Archived,
		Issues: map[string][]string{}}
	for _, i := range issues {
		out.Issues[i.Issue] = append(out.Issues[i.Issue], i.Slug)
	}
	httpx.JSON(w, http.StatusOK, out)
}
