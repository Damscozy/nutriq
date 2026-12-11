package foods

// The single write path for catalogue records, shared by the seed and the admin API, so both obey the same
// validation, normalisation and summary refresh (ADR-007).

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/nutrition"
)

var (
	FoodTypes          = []string{"ingredient", "prepared_meal"}
	Bases              = []string{"measured", "label", "calculated", "estimated"}
	ServingBases       = []string{"measured", "label", "estimated"}
	VerificationStates = []string{"verified", "unverified", "pending_review"}
	Allergens          = []string{"peanut", "tree_nut", "milk", "egg", "fish", "shellfish", "soy", "wheat_gluten", "sesame"}
	Presences          = []string{"contains", "may_contain"}
	MealRoles          = []string{"base", "protein", "side", "soup", "snack", "breakfast"}
	slugRe             = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	attrRe             = regexp.MustCompile(`^[a-z][a-z0-9_]{1,39}$`)
)

type NutrientInput struct {
	Code               string     `json:"code"`
	Amount             float64    `json:"amount"`
	PerQuantity        float64    `json:"per_quantity,omitempty"`
	PerUnit            string     `json:"per_unit,omitempty"`
	Basis              string     `json:"basis"`
	VerificationStatus string     `json:"verification_status"`
	Source             string     `json:"source"` // data source slug
	SourceReference    *string    `json:"source_reference,omitempty"`
	ReviewedAt         *time.Time `json:"reviewed_at,omitempty"`
}

type ServingInput struct {
	Label              string  `json:"label"`
	Quantity           float64 `json:"quantity"`
	Unit               string  `json:"unit"`
	Grams              float64 `json:"grams"`
	IsDefault          bool    `json:"is_default"`
	Basis              string  `json:"basis"`
	VerificationStatus string  `json:"verification_status"`
	Source             string  `json:"source"`
	SourceReference    *string `json:"source_reference,omitempty"`
}

type IngredientInput struct {
	Name         string     `json:"name"`
	FoodID       *uuid.UUID `json:"food_id,omitempty"`
	GramsPer100g *float64   `json:"grams_per_100g,omitempty"`
	Notes        *string    `json:"notes,omitempty"`
}

type AllergenInput struct {
	Allergen string  `json:"allergen"`
	Presence string  `json:"presence"`
	Notes    *string `json:"notes,omitempty"`
}

type ImageInput struct {
	URL         string  `json:"url"`
	AltText     string  `json:"alt_text"`
	Attribution *string `json:"attribution,omitempty"`
	Licence     *string `json:"licence,omitempty"`
	IsPrimary   bool    `json:"is_primary"`
}

type PriceInput struct {
	Amount   float64 `json:"amount"`
	Currency string  `json:"currency"`
	PerG     float64 `json:"per_g"`
}

// FoodInput is a complete catalogue record. Child lists replace what is stored.
type FoodInput struct {
	Slug              string            `json:"slug"`
	Name              string            `json:"name"`
	AltNames          []string          `json:"alternative_names"`
	Category          string            `json:"category"`
	FoodType          string            `json:"food_type"`
	Cuisine           *string           `json:"cuisine"`
	CountryCode       *string           `json:"country_code"`
	PreparationMethod *string           `json:"preparation_method"`
	Description       string            `json:"description"`
	Ingredients       []IngredientInput `json:"ingredients"`
	Nutrients         []NutrientInput   `json:"nutrients"`
	Servings          []ServingInput    `json:"servings"`
	Allergens         []AllergenInput   `json:"allergens"`
	DietaryAttributes []string          `json:"dietary_attributes"`
	Images            []ImageInput      `json:"images"`
	MealRoles         []string          `json:"meal_roles"`
	Price             *PriceInput       `json:"price_estimate"`
	Status            string            `json:"status"`
}

// Lookups the validator needs from the database.
type Lookups struct {
	Categories map[string]bool
	Methods    map[string]bool
	Nutrients  map[string]nutrition.NutrientDef
	Sources    map[string]db.FoodDataSource
}

func LoadLookups(ctx context.Context, q *db.Queries) (Lookups, error) {
	l := Lookups{Categories: map[string]bool{}, Methods: map[string]bool{}, Nutrients: map[string]nutrition.NutrientDef{}, Sources: map[string]db.FoodDataSource{}}
	cats, err := q.ListFoodCategories(ctx)
	if err != nil {
		return l, err
	}
	for _, c := range cats {
		l.Categories[c.Slug] = true
	}
	ms, err := q.ListPreparationMethods(ctx)
	if err != nil {
		return l, err
	}
	for _, m := range ms {
		l.Methods[m.Slug] = true
	}
	ns, err := q.ListNutrients(ctx)
	if err != nil {
		return l, err
	}
	for _, n := range ns {
		l.Nutrients[n.Code] = toDef(n)
	}
	ss, err := q.ListDataSources(ctx)
	if err != nil {
		return l, err
	}
	for _, s := range ss {
		l.Sources[s.Slug] = s
	}
	return l, nil
}

func toDef(n db.Nutrient) nutrition.NutrientDef {
	d := nutrition.NutrientDef{Code: n.Code, Name: n.Name, Unit: n.Unit, Sort: int(n.SortOrder), Core: n.IsCore}
	if n.FdcNutrientID != nil {
		d.FDCID = int(*n.FdcNutrientID)
	}
	return d
}

// Normalise trims text, de-duplicates lists and fills defaults. Call before Validate.
func (in *FoodInput) Normalise() {
	in.Slug = strings.TrimSpace(strings.ToLower(in.Slug))
	in.Name = httpx.CleanText(in.Name, 120)
	in.Description = httpx.CleanText(in.Description, 1000)
	in.AltNames = httpx.CleanTokens(in.AltNames, 80, 30)
	if in.FoodType == "" {
		in.FoodType = "ingredient"
	}
	if in.Status == "" {
		in.Status = "active"
	}
	if in.CountryCode != nil {
		c := strings.ToUpper(strings.TrimSpace(*in.CountryCode))
		in.CountryCode = &c
	}
	for i := range in.Nutrients {
		if in.Nutrients[i].PerQuantity == 0 {
			in.Nutrients[i].PerQuantity = 100
		}
		if in.Nutrients[i].PerUnit == "" {
			in.Nutrients[i].PerUnit = "g"
		}
	}
	// Exactly one default serving when there are servings.
	hasDefault := slices.ContainsFunc(in.Servings, func(s ServingInput) bool { return s.IsDefault })
	if !hasDefault && len(in.Servings) > 0 {
		in.Servings[0].IsDefault = true
	}
	slices.Sort(in.DietaryAttributes)
	in.DietaryAttributes = slices.Compact(in.DietaryAttributes)
	if in.MealRoles == nil {
		in.MealRoles = []string{}
	}
}

// Validate returns field errors keyed like the JSON (e.g. "nutrients[2].amount").
func (in FoodInput) Validate(l Lookups) error {
	v := httpx.NewValidator()
	v.Check(slugRe.MatchString(in.Slug) && len(in.Slug) <= 80, "slug", "must be lowercase words separated by hyphens")
	v.Check(in.Name != "", "name", "is required")
	v.Check(l.Categories[in.Category], "category", "is not a known category")
	v.Check(slices.Contains(FoodTypes, in.FoodType), "food_type", "must be ingredient or prepared_meal")
	v.Check(in.Status == "active" || in.Status == "archived", "status", "must be active or archived")
	if in.PreparationMethod != nil {
		v.Check(l.Methods[*in.PreparationMethod], "preparation_method", "is not a known preparation method")
	}
	if in.CountryCode != nil {
		v.Check(len(*in.CountryCode) == 2, "country_code", "must be a two-letter country code")
	}
	seen := map[string]bool{}
	macros := 0.0
	for i, n := range in.Nutrients {
		f := fmt.Sprintf("nutrients[%d]", i)
		def, ok := l.Nutrients[n.Code]
		v.Check(ok, f+".code", "is not a known nutrient")
		v.Check(!seen[n.Code], f+".code", "is listed twice")
		seen[n.Code] = true
		v.Check(n.Amount >= 0, f+".amount", "must not be negative")
		v.Check(n.PerQuantity > 0, f+".per_quantity", "must be greater than 0")
		v.Check(n.PerUnit == "g" || n.PerUnit == "ml", f+".per_unit", "must be g or ml")
		v.Check(slices.Contains(Bases, n.Basis), f+".basis", "must be measured, label, calculated or estimated")
		v.Check(slices.Contains(VerificationStates, n.VerificationStatus), f+".verification_status", "is not a valid status")
		v.Check(!(n.Basis == "estimated" && n.VerificationStatus == "verified"), f+".verification_status", "an estimate cannot be verified")
		_, srcOK := l.Sources[n.Source]
		v.Check(srcOK, f+".source", "is not a known data source")
		if ok && n.PerQuantity > 0 {
			per100 := n.Amount * 100 / n.PerQuantity
			switch def.Unit {
			case "kcal":
				v.Check(per100 <= 900, f+".amount", "is above the energy density of pure fat")
			case "g":
				v.Check(per100 <= 100, f+".amount", "cannot exceed the reference quantity")
			}
			if n.Code == "protein" || n.Code == "carbohydrate" || n.Code == "fat" {
				macros += per100
			}
		}
	}
	v.Check(macros <= 101, "nutrients", "protein, carbohydrate and fat together exceed 100 g per 100 g")
	if seen["saturated_fat"] && seen["fat"] {
		v.Check(amountOf(in.Nutrients, "saturated_fat") <= amountOf(in.Nutrients, "fat")+0.05, "nutrients", "saturated fat cannot exceed total fat")
	}
	if seen["sugars"] && seen["carbohydrate"] {
		v.Check(amountOf(in.Nutrients, "sugars") <= amountOf(in.Nutrients, "carbohydrate")+0.5, "nutrients", "sugars cannot exceed carbohydrate")
	}
	labels := map[string]bool{}
	defaults := 0
	for i, s := range in.Servings {
		f := fmt.Sprintf("servings[%d]", i)
		v.Check(strings.TrimSpace(s.Label) != "", f+".label", "is required")
		v.Check(!labels[s.Label], f+".label", "is listed twice")
		labels[s.Label] = true
		v.Check(s.Quantity > 0, f+".quantity", "must be greater than 0")
		v.Check(slices.Contains(nutrition.ServingUnits(), s.Unit), f+".unit", "is not a supported serving unit")
		v.Check(s.Grams > 0 && s.Grams <= nutrition.MaxItemGrams, f+".grams", "must be between 0 and 20000")
		v.Check(slices.Contains(ServingBases, s.Basis), f+".basis", "must be measured, label or estimated")
		v.Check(slices.Contains(VerificationStates, s.VerificationStatus), f+".verification_status", "is not a valid status")
		v.Check(!(s.Basis == "estimated" && s.VerificationStatus == "verified"), f+".verification_status", "an estimate cannot be verified")
		_, srcOK := l.Sources[s.Source]
		v.Check(srcOK, f+".source", "is not a known data source")
		if s.Unit == "g" {
			v.Check(abs(s.Grams-s.Quantity) < 0.01, f+".grams", "must equal quantity for a gram serving")
		}
		if s.IsDefault {
			defaults++
		}
	}
	v.Check(defaults <= 1, "servings", "only one serving can be the default")
	al := map[string]bool{}
	for i, a := range in.Allergens {
		f := fmt.Sprintf("allergens[%d]", i)
		v.Check(slices.Contains(Allergens, a.Allergen), f+".allergen", "is not a known allergen")
		v.Check(slices.Contains(Presences, a.Presence), f+".presence", "must be contains or may_contain")
		v.Check(!al[a.Allergen], f+".allergen", "is listed twice")
		al[a.Allergen] = true
	}
	for i, a := range in.DietaryAttributes {
		v.Check(attrRe.MatchString(a), fmt.Sprintf("dietary_attributes[%d]", i), "must be a lowercase code")
	}
	for i, r := range in.MealRoles {
		v.Check(slices.Contains(MealRoles, r), fmt.Sprintf("meal_roles[%d]", i), "is not a known meal role")
	}
	for i, ing := range in.Ingredients {
		f := fmt.Sprintf("ingredients[%d]", i)
		v.Check(strings.TrimSpace(ing.Name) != "", f+".name", "is required")
		if ing.GramsPer100g != nil {
			v.Check(*ing.GramsPer100g > 0, f+".grams_per_100g", "must be greater than 0")
		}
	}
	primaries := 0
	for i, im := range in.Images {
		f := fmt.Sprintf("images[%d]", i)
		v.Check(strings.HasPrefix(im.URL, "https://"), f+".url", "must be an https URL")
		if im.IsPrimary {
			primaries++
		}
	}
	v.Check(primaries <= 1, "images", "only one image can be primary")
	if in.Price != nil {
		v.Check(in.Price.Amount >= 0 && in.Price.PerG > 0 && len(in.Price.Currency) == 3, "price_estimate", "needs amount, a 3-letter currency and per_g")
	}
	return v.Err()
}

func amountOf(ns []NutrientInput, code string) float64 {
	for _, n := range ns {
		if n.Code == code {
			return n.Amount * 100 / n.PerQuantity
		}
	}
	return 0
}

func abs(f float64) float64 {
	if f < 0 {
		return -f
	}
	return f
}

// Save creates (id == nil) or replaces a food and all of its child records, refreshes the summary columns and
// search document, and writes an audit entry. Run it inside a transaction.
func Save(ctx context.Context, q *db.Queries, l Lookups, id *uuid.UUID, in FoodInput, actor *uuid.UUID, action string) (uuid.UUID, error) {
	var price, perG *float64
	var currency *string
	if in.Price != nil {
		price, perG, currency = &in.Price.Amount, &in.Price.PerG, &in.Price.Currency
	}
	altNames := in.AltNames
	if altNames == nil {
		altNames = []string{}
	}
	var foodID uuid.UUID
	if id == nil {
		newID, err := q.InsertFoodCore(ctx, db.InsertFoodCoreParams{Slug: in.Slug, Name: in.Name, LocalNames: altNames, Category: in.Category,
			CountryCode: in.CountryCode, Description: in.Description, FoodType: in.FoodType, Cuisine: in.Cuisine,
			PreparationMethod: in.PreparationMethod, MealRoles: in.MealRoles, PriceAmount: price, PriceCurrency: currency, PricePerG: perG,
			Status: in.Status})
		if err != nil {
			if database.IsUniqueViolation(err) {
				return uuid.Nil, httpx.Validation(map[string]string{"slug": "is already used by another food"})
			}
			return uuid.Nil, err
		}
		foodID = newID
	} else {
		foodID = *id
		err := q.UpdateFoodCore(ctx, db.UpdateFoodCoreParams{ID: foodID, Slug: in.Slug, Name: in.Name, LocalNames: altNames, Category: in.Category,
			CountryCode: in.CountryCode, Description: in.Description, FoodType: in.FoodType, Cuisine: in.Cuisine,
			PreparationMethod: in.PreparationMethod, MealRoles: in.MealRoles, PriceAmount: price, PriceCurrency: currency, PricePerG: perG,
			Status: in.Status})
		if err != nil {
			if database.IsUniqueViolation(err) {
				return uuid.Nil, httpx.Validation(map[string]string{"slug": "is already used by another food"})
			}
			return uuid.Nil, err
		}
	}
	if err := q.DeleteFoodNutrients(ctx, foodID); err != nil {
		return uuid.Nil, err
	}
	for _, n := range in.Nutrients {
		if err := q.InsertFoodNutrient(ctx, db.InsertFoodNutrientParams{FoodID: foodID, NutrientCode: n.Code, Amount: n.Amount,
			PerQuantity: n.PerQuantity, PerUnit: n.PerUnit, Basis: n.Basis, VerificationStatus: n.VerificationStatus,
			DataSourceID: l.Sources[n.Source].ID, SourceReference: n.SourceReference, ReviewedAt: n.ReviewedAt}); err != nil {
			return uuid.Nil, err
		}
	}
	if err := q.DeleteFoodServings(ctx, foodID); err != nil {
		return uuid.Nil, err
	}
	for i, s := range in.Servings {
		if err := q.InsertFoodServing(ctx, db.InsertFoodServingParams{FoodID: foodID, Label: s.Label, Quantity: s.Quantity, Unit: s.Unit,
			Grams: s.Grams, IsDefault: s.IsDefault, Basis: s.Basis, VerificationStatus: s.VerificationStatus,
			DataSourceID: l.Sources[s.Source].ID, SourceReference: s.SourceReference, SortOrder: int32(i)}); err != nil {
			return uuid.Nil, err
		}
	}
	if err := q.DeleteFoodAllergens(ctx, foodID); err != nil {
		return uuid.Nil, err
	}
	for _, a := range in.Allergens {
		if err := q.InsertFoodAllergen(ctx, db.InsertFoodAllergenParams{FoodID: foodID, Allergen: a.Allergen, Presence: a.Presence, Notes: a.Notes}); err != nil {
			return uuid.Nil, err
		}
	}
	if err := q.DeleteFoodDietaryAttributes(ctx, foodID); err != nil {
		return uuid.Nil, err
	}
	for _, a := range in.DietaryAttributes {
		if err := q.InsertFoodDietaryAttribute(ctx, db.InsertFoodDietaryAttributeParams{FoodID: foodID, Attribute: a}); err != nil {
			return uuid.Nil, err
		}
	}
	if err := q.DeleteFoodIngredients(ctx, foodID); err != nil {
		return uuid.Nil, err
	}
	for i, ing := range in.Ingredients {
		if ing.FoodID != nil && *ing.FoodID == foodID {
			return uuid.Nil, httpx.Validation(map[string]string{fmt.Sprintf("ingredients[%d].food_id", i): "a food cannot be its own ingredient"})
		}
		if err := q.InsertFoodIngredient(ctx, db.InsertFoodIngredientParams{FoodID: foodID, Position: int32(i + 1), Name: strings.TrimSpace(ing.Name),
			IngredientFoodID: ing.FoodID, GramsPer100g: ing.GramsPer100g, Notes: ing.Notes}); err != nil {
			if database.IsForeignKeyViolation(err) {
				return uuid.Nil, httpx.Validation(map[string]string{fmt.Sprintf("ingredients[%d].food_id", i): "is not a known food"})
			}
			return uuid.Nil, err
		}
	}
	if err := q.DeleteFoodImages(ctx, foodID); err != nil {
		return uuid.Nil, err
	}
	for i, im := range in.Images {
		if err := q.InsertFoodImage(ctx, db.InsertFoodImageParams{FoodID: foodID, Url: im.URL, AltText: im.AltText, Attribution: im.Attribution,
			Licence: im.Licence, IsPrimary: im.IsPrimary, SortOrder: int32(i)}); err != nil {
			return uuid.Nil, err
		}
	}
	if err := q.RefreshFoodSummary(ctx, foodID); err != nil {
		return uuid.Nil, err
	}
	if err := q.RefreshFoodSearch(ctx, foodID); err != nil {
		return uuid.Nil, err
	}
	if action != "" {
		changes, _ := json.Marshal(in)
		if err := q.InsertFoodAudit(ctx, db.InsertFoodAuditParams{FoodID: foodID, ActorUserID: actor, Action: action, Changes: changes}); err != nil {
			return uuid.Nil, err
		}
	}
	return foodID, nil
}
