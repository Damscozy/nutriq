package foods

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"strings"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods/fdc"
	"github.com/nutriq/backend/internal/foods/seeddata"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/nutrition"
)

const (
	SourceFDC         = "usda-fdc-sr-legacy"
	SourceEstimate    = "nutriq-recipe-estimate"
	SourceCalculation = "nutriq-recipe-calculation"
)

// SeedCategoryParents mirrors the category tree created by migrations 00003-00004 (used where no database is
// available, such as SeedSummaries in unit tests).
var SeedCategoryParents = map[string]string{"swallows": "tubers", "white_rice": "rice_grains", "brown_rice": "rice_grains",
	"ofada_rice": "rice_grains", "jollof_rice": "rice_grains", "fried_rice": "rice_grains", "freshwater_fish": "fish_seafood",
	"saltwater_fish": "fish_seafood", "shellfish": "fish_seafood", "smoked_fish": "fish_seafood", "dried_fish": "fish_seafood"}

// RootOf returns the top-level category in the seeded tree.
func RootOf(slug string) string {
	for i := 0; i < 20; i++ {
		p, ok := SeedCategoryParents[slug]
		if !ok {
			return slug
		}
		slug = p
	}
	return slug
}

type seedRecipeItem struct {
	FoodSlug string  `json:"food_slug"`
	Grams    float64 `json:"grams"`
}

// seedFood is one entry of seeddata/foods.json. Nutrition comes from exactly one of: an FDC record (by NDB
// number, values machine-extracted into fdc_sr_legacy.json), a recipe calculated by the engine from catalogue
// ingredients, a labelled NutriQ estimate, or nothing at all (the food is then marked incomplete).
type seedFood struct {
	Slug              string   `json:"slug"`
	Name              string   `json:"name"`
	AltNames          []string `json:"alt_names"`
	Category          string   `json:"category"`
	FoodType          string   `json:"food_type"`
	Cuisine           *string  `json:"cuisine"`
	CountryCode       *string  `json:"country_code"`
	Region            *string  `json:"region"`
	PreparationMethod *string  `json:"preparation_method"`
	Description       string   `json:"description"`
	Ingredients       []struct {
		Name     string  `json:"name"`
		FoodSlug *string `json:"food_slug"`
	} `json:"ingredients"`
	Nutrition *struct {
		FDCNDB   int                `json:"fdc_ndb"`
		Match    string             `json:"match"` // exact | proxy
		Note     string             `json:"note"`
		Estimate map[string]float64 `json:"estimate"`
		Recipe   []seedRecipeItem   `json:"recipe"`
		Yield    *float64           `json:"yield_factor"`
	} `json:"nutrition"`
	Servings []struct {
		Label    string  `json:"label"`
		Quantity float64 `json:"quantity"`
		Unit     string  `json:"unit"`
		Grams    float64 `json:"grams"`
		Default  bool    `json:"default"`
	} `json:"servings"`
	Allergens []struct {
		Allergen string  `json:"allergen"`
		Presence string  `json:"presence"`
		Notes    *string `json:"notes"`
	} `json:"allergens"`
	AllergenStatus  string   `json:"allergen_status"`
	Animal          string   `json:"animal"`
	MealRoles       []string `json:"meal_roles"`
	PriceNGNPer100g *float64 `json:"price_ngn_per_100g"`
}

type fdcDoc struct {
	Version string     `json:"version"`
	Foods   []fdc.Food `json:"foods"`
}

func loadSeed() ([]seedFood, map[int]fdc.Food, error) {
	var items []seedFood
	if err := json.Unmarshal(seeddata.FoodsJSON, &items); err != nil {
		return nil, nil, fmt.Errorf("decode seed foods: %w", err)
	}
	var doc fdcDoc
	if err := json.Unmarshal(seeddata.FDCJSON, &doc); err != nil {
		return nil, nil, fmt.Errorf("decode FDC extract: %w", err)
	}
	byNDB := map[int]fdc.Food{}
	for _, f := range doc.Foods {
		byNDB[f.NDB] = f
	}
	return items, byNDB, nil
}

// SeedNDBNumbers lists the SR Legacy records the seed catalogue references (input for cmd/fdc-extract).
func SeedNDBNumbers() ([]int, error) {
	var items []seedFood
	if err := json.Unmarshal(seeddata.FoodsJSON, &items); err != nil {
		return nil, err
	}
	seen := map[int]bool{}
	var out []int
	for _, it := range items {
		if it.Nutrition != nil && it.Nutrition.FDCNDB != 0 && !seen[it.Nutrition.FDCNDB] {
			seen[it.Nutrition.FDCNDB] = true
			out = append(out, it.Nutrition.FDCNDB)
		}
	}
	sort.Ints(out)
	return out, nil
}

func strp(s string) *string { return &s }

// SeedInputs converts the seed catalogue into FoodInputs. Ingredient links are returned separately by slug
// because ids only exist after the first pass.
func SeedInputs() ([]FoodInput, map[string][]*string, error) {
	items, byNDB, err := loadSeed()
	if err != nil {
		return nil, nil, err
	}
	out := make([]FoodInput, 0, len(items))
	links := map[string][]*string{}
	recipes := map[string]int{}
	for _, it := range items {
		attrs := DietAttributesFor(it.Animal)
		if attrs == nil {
			return nil, nil, fmt.Errorf("%s: unknown animal class %q", it.Slug, it.Animal)
		}
		allergenStatus := it.AllergenStatus
		if allergenStatus == "" {
			// Curated from the listed ingredients of a typical recipe, not from a label or a review.
			allergenStatus = "derived"
		}
		in := FoodInput{Slug: it.Slug, Name: it.Name, AltNames: it.AltNames, Category: it.Category, FoodType: it.FoodType,
			Cuisine: it.Cuisine, CountryCode: it.CountryCode, Region: it.Region, PreparationMethod: it.PreparationMethod,
			Description: it.Description, DietaryAttributes: attrs, AllergenStatus: allergenStatus, MealRoles: it.MealRoles, Status: "active"}
		if in.MealRoles == nil {
			in.MealRoles = []string{}
		}
		if it.PriceNGNPer100g != nil {
			in.Price = &PriceInput{Amount: *it.PriceNGNPer100g, Currency: "NGN", PerG: 100}
		}
		for _, ing := range it.Ingredients {
			in.Ingredients = append(in.Ingredients, IngredientInput{Name: ing.Name})
			links[it.Slug] = append(links[it.Slug], ing.FoodSlug)
		}
		if it.Nutrition != nil && len(it.Nutrition.Recipe) > 0 {
			// A calculated recipe lists exactly its recipe ingredients, with quantities.
			in.Ingredients, links[it.Slug] = nil, nil
			for _, r := range it.Nutrition.Recipe {
				g, u := r.Grams, "g"
				in.Ingredients = append(in.Ingredients, IngredientInput{Name: r.FoodSlug, Quantity: &g, Unit: &u})
				links[it.Slug] = append(links[it.Slug], strp(r.FoodSlug))
			}
		}
		for _, a := range it.Allergens {
			in.Allergens = append(in.Allergens, AllergenInput{Allergen: a.Allergen, Presence: a.Presence, Notes: a.Notes})
		}
		fdcStatus := ""
		switch {
		case it.Nutrition == nil:
			// No published composition data yet: the food is listed without numbers rather than with invented ones.
		case it.Nutrition.FDCNDB != 0:
			rec, ok := byNDB[it.Nutrition.FDCNDB]
			if !ok {
				return nil, nil, fmt.Errorf("%s: NDB %d missing from fdc_sr_legacy.json; run cmd/fdc-extract", it.Slug, it.Nutrition.FDCNDB)
			}
			fdcStatus = "verified"
			ref := fmt.Sprintf("FDC %d (NDB %d): %s", rec.FDCID, rec.NDB, rec.Description)
			if it.Nutrition.Match == "proxy" {
				// A measured record for a similar food: real data, but its fit for this food needs review.
				fdcStatus = "unverified"
				ref = "Closest available record, " + ref
				if it.Nutrition.Note != "" {
					ref += ". " + it.Nutrition.Note
				}
			}
			codes := make([]string, 0, len(rec.Nutrients))
			for c := range rec.Nutrients {
				codes = append(codes, c)
			}
			sort.Strings(codes)
			for _, c := range codes {
				in.Nutrients = append(in.Nutrients, NutrientInput{Code: c, Amount: rec.Nutrients[c], PerQuantity: 100, PerUnit: "g",
					Basis: "measured", VerificationStatus: fdcStatus, Source: SourceFDC, SourceReference: strp(ref)})
			}
			for _, p := range rec.Portions {
				unit, ok := fdc.PortionUnit(p)
				if !ok {
					continue
				}
				in.Servings = append(in.Servings, ServingInput{Label: fdc.PortionLabel(p), Quantity: p.Amount, Unit: unit,
					Grams: math.Round(p.GramWeight*100) / 100, Basis: "measured", VerificationStatus: fdcStatus, Source: SourceFDC,
					SourceReference: strp(fmt.Sprintf("FDC %d household measure", rec.FDCID))})
			}
		case len(it.Nutrition.Recipe) > 0:
			recipes[it.Slug] = len(out) // calculated below, once every ingredient has its values
		default:
			note := it.Nutrition.Note
			codes := make([]string, 0, len(it.Nutrition.Estimate))
			for c := range it.Nutrition.Estimate {
				codes = append(codes, c)
			}
			sort.Strings(codes)
			for _, c := range codes {
				in.Nutrients = append(in.Nutrients, NutrientInput{Code: c, Amount: it.Nutrition.Estimate[c], PerQuantity: 100, PerUnit: "g",
					Basis: "estimated", VerificationStatus: "estimated", Source: SourceEstimate, SourceReference: strp(note)})
			}
		}
		// Local servings from the seed file are NutriQ estimates; they go first and win the default.
		var local []ServingInput
		for _, s := range it.Servings {
			local = append(local, ServingInput{Label: s.Label, Quantity: s.Quantity, Unit: s.Unit, Grams: s.Grams, IsDefault: s.Default,
				Basis: "estimated", VerificationStatus: "estimated", Source: SourceEstimate})
		}
		merged := append(local, in.Servings...)
		in.Servings = dedupeServings(merged)
		out = append(out, in)
	}
	bySlug := map[string]FoodInput{}
	for _, in := range out {
		bySlug[in.Slug] = in
	}
	for _, it := range items {
		idx, ok := recipes[it.Slug]
		if !ok {
			continue
		}
		ns, ref, err := calculateSeedRecipe(it.Slug, it.Nutrition.Recipe, it.Nutrition.Yield, it.Nutrition.Note, bySlug)
		if err != nil {
			return nil, nil, err
		}
		for _, n := range ns {
			n.SourceReference = strp(ref)
			out[idx].Nutrients = append(out[idx].Nutrients, n)
		}
		for k, r := range it.Nutrition.Recipe {
			out[idx].Ingredients[k].Name = strings.ToLower(bySlug[r.FoodSlug].Name)
		}
	}
	for i := range out {
		out[i].Normalise()
	}
	return out, links, nil
}

// calculateSeedRecipe runs the nutrition engine over a recipe's catalogue ingredients. Nutrients that any
// ingredient lacks are left out (incomplete), never filled with zero.
func calculateSeedRecipe(slug string, items []seedRecipeItem, yield *float64, note string, foods map[string]FoodInput) ([]NutrientInput, string, error) {
	data := map[uuid.UUID]nutrition.FoodData{}
	var req []nutrition.Item
	parts := []string{}
	for _, r := range items {
		ing, ok := foods[r.FoodSlug]
		if !ok {
			return nil, "", fmt.Errorf("%s: recipe ingredient %q is not in the seed", slug, r.FoodSlug)
		}
		id := uuid.NewSHA1(uuid.NameSpaceURL, []byte("nutriq-food:"+ing.Slug))
		fd := nutrition.FoodData{ID: id, Name: ing.Name, Nutrients: map[string]nutrition.Value{}}
		for _, n := range ing.Nutrients {
			if n.VerificationStatus == "rejected" {
				continue
			}
			fd.Nutrients[n.Code] = nutrition.Value{Amount: n.Amount, PerQuantity: n.PerQuantity, PerUnit: n.PerUnit, Basis: n.Basis,
				VerificationStatus: n.VerificationStatus}
		}
		data[id] = fd
		req = append(req, nutrition.Item{FoodID: id, Quantity: r.Grams, Unit: "g"})
		parts = append(parts, fmt.Sprintf("%s %s g", ing.Name, trimNum(r.Grams)))
	}
	res, err := nutrition.CalculateRecipe(nutrition.DefaultNutrients, nutrition.RecipeInput{Items: req, Servings: 1, YieldFactor: yield}, data)
	if err != nil {
		return nil, "", fmt.Errorf("%s: recipe: %w", slug, err)
	}
	var out []NutrientInput
	for _, a := range res.Per100g {
		if a.Complete == nil || !*a.Complete {
			continue
		}
		out = append(out, NutrientInput{Code: a.Code, Amount: math.Round(a.Raw()*10000) / 10000, PerQuantity: 100, PerUnit: "g",
			Basis: "calculated", VerificationStatus: "unverified", Source: SourceCalculation})
	}
	basis := "raw ingredient weight"
	if yield != nil {
		basis = fmt.Sprintf("yield factor %s", trimNum(*yield))
	}
	ref := fmt.Sprintf("Calculated from %s (per 100 g on %s).", strings.Join(parts, ", "), basis)
	if note != "" {
		ref += " " + note
	}
	return out, ref, nil
}

func trimNum(v float64) string {
	return strings.TrimRight(strings.TrimRight(fmt.Sprintf("%.2f", v), "0"), ".")
}

func dedupeServings(in []ServingInput) []ServingInput {
	seen := map[string]bool{}
	out := make([]ServingInput, 0, len(in))
	for _, s := range in {
		if seen[s.Label] {
			continue
		}
		seen[s.Label] = true
		out = append(out, s)
	}
	return out
}

// Seed upserts the embedded catalogue by slug. Safe to run repeatedly; it never deletes foods (plans may
// reference them) and writes no audit entries.
func Seed(ctx context.Context, q *db.Queries) (int, error) {
	inputs, links, err := SeedInputs()
	if err != nil {
		return 0, err
	}
	l, err := LoadLookups(ctx, q)
	if err != nil {
		return 0, err
	}
	ids := map[string]uuid.UUID{}
	save := func(in FoodInput) error {
		if err := in.Validate(l); err != nil {
			return fmt.Errorf("%s: %w (%v)", in.Slug, err, detailsOf(err))
		}
		var id *uuid.UUID
		if f, err := q.GetFoodBySlug(ctx, in.Slug); err == nil {
			id = &f.ID
		} else if !database.IsNotFound(err) {
			return err
		}
		saved, err := Save(ctx, q, l, id, in, nil, "")
		if err != nil {
			return fmt.Errorf("save %s: %w (%v)", in.Slug, err, detailsOf(err))
		}
		ids[in.Slug] = saved
		return nil
	}
	for _, in := range inputs {
		if err := save(in); err != nil {
			return 0, err
		}
	}
	// Second pass: link ingredients to catalogue foods now that every slug has an id.
	for _, in := range inputs {
		changed := false
		for i, slug := range links[in.Slug] {
			if slug == nil {
				continue
			}
			id, ok := ids[*slug]
			if !ok {
				return 0, fmt.Errorf("%s: ingredient links unknown food %q", in.Slug, *slug)
			}
			in.Ingredients[i].FoodID = &id
			changed = true
		}
		if changed {
			if err := save(in); err != nil {
				return 0, err
			}
		}
	}
	return len(inputs), nil
}

func detailsOf(err error) map[string]string {
	if e := httpx.AsError(err); e != nil {
		return e.Details
	}
	return nil
}

// SeedSummaries returns the planning view (db.Food summary columns) of seed foods that have core nutrition,
// computed the same way as RefreshFoodSummary. Used by unit tests that need the catalogue without a database.
func SeedSummaries() ([]db.Food, error) {
	inputs, _, err := SeedInputs()
	if err != nil {
		return nil, err
	}
	var out []db.Food
	for _, in := range inputs {
		amt := map[string]NutrientInput{}
		for _, n := range in.Nutrients {
			amt[n.Code] = n
		}
		core := []string{"energy_kcal", "protein", "carbohydrate", "fat"}
		ok := true
		status := "verified"
		for _, c := range core {
			n, has := amt[c]
			if !has || n.VerificationStatus == "rejected" {
				ok = false
				break
			}
			if n.VerificationStatus == "estimated" || status == "estimated" {
				status = "estimated"
			} else if n.VerificationStatus == "unverified" {
				status = "unverified"
			}
		}
		if !ok || in.Status != "active" {
			continue
		}
		r1 := func(v float64) float64 { return math.Round(v*10) / 10 }
		var names []string
		for _, t := range in.Translations {
			names = append(names, t.AlternativeNames...)
		}
		f := db.Food{ID: uuid.NewSHA1(uuid.NameSpaceURL, []byte("nutriq-food:"+in.Slug)), Slug: in.Slug, Name: in.Name, LocalNames: names,
			Category: in.Category, RootCategory: RootOf(in.Category), AllergenStatus: in.AllergenStatus,
			Kcal100g: r1(amt["energy_kcal"].Amount), Protein100g: r1(amt["protein"].Amount),
			Carbs100g: r1(amt["carbohydrate"].Amount), Fat100g: r1(amt["fat"].Amount), DietTags: DietTagsFromAttributes(in.DietaryAttributes),
			MealRoles: in.MealRoles, VerificationStatus: status, Status: in.Status, HasCoreNutrition: true, FoodType: in.FoodType,
			ServingSizeG: 100, ServingDescription: "100 g"}
		if fib, has := amt["fibre"]; has {
			v := r1(fib.Amount)
			f.Fiber100g = &v
		}
		for _, ing := range in.Ingredients {
			f.Ingredients = append(f.Ingredients, ing.Name)
		}
		for _, a := range in.Allergens {
			f.Allergens = append(f.Allergens, a.Allergen)
		}
		sort.Strings(f.Allergens)
		for _, s := range in.Servings {
			if s.IsDefault {
				f.ServingSizeG, f.ServingDescription = s.Grams, s.Label
			}
		}
		if in.Price != nil {
			f.PriceAmount, f.PriceCurrency, f.PricePerG = &in.Price.Amount, &in.Price.Currency, &in.Price.PerG
		}
		out = append(out, f)
	}
	return out, nil
}

// NutrientDefsFromDB loads nutrient definitions in display order.
func NutrientDefsFromDB(ctx context.Context, q *db.Queries) ([]nutrition.NutrientDef, error) {
	ns, err := q.ListNutrients(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]nutrition.NutrientDef, 0, len(ns))
	for _, n := range ns {
		out = append(out, toDef(n))
	}
	return out, nil
}
