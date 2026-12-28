// Package eligibility decides whether catalogue foods suit one user's allergies and dietary restrictions.
//
// The rules run in code against the backend's structured records (user_allergies, user_dietary_restrictions,
// preferences, food_allergens including ingredient-level allergens, food_dietary_attributes and nutrient values);
// they never depend on an AI prompt. Missing data is never read as safe: a food whose allergen information is
// incomplete, or whose diet suitability is unknown, is reported as insufficient_data rather than eligible.
//
// Results are computed per request and never cached, so a change to a user's allergies or to a food's allergen
// records takes effect immediately.
package eligibility

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods"
	"github.com/nutriq/backend/internal/mealplans"
)

// LowSodiumLimitMg is the per-100 g sodium level above which a food needs review for a low-sodium restriction
// (0.6 g sodium per 100 g is the UK "high" front-of-pack threshold for salt 1.5 g/100 g).
const LowSodiumLimitMg = 600.0

// Facts are the food-side records the rules read.
type Facts struct {
	Food       db.Food
	Allergens  []db.ListEffectiveAllergensRow
	Attributes map[string]bool // code -> value; absent means not known
	SodiumMg   *float64        // per 100 g; nil when unknown
}

var dietNames = map[string]string{"vegan": "vegan", "vegetarian": "vegetarian", "pescatarian": "pescatarian"}

// meatCategories are top-level categories whose foods need a halal attribute for a halal user.
var meatCategories = []string{"meat_poultry"}

// Evaluate applies the rules. Precedence: excluded > insufficient_data > requires_review > eligible; every reason
// found is listed so the user can see all of them.
func Evaluate(r mealplans.Restrictions, f Facts) foods.Eligibility {
	out := foods.Eligibility{Reasons: []foods.EligibilityReason{}}
	add := func(code, effect, msg string) {
		out.Reasons = append(out.Reasons, foods.EligibilityReason{Code: code, Effect: effect, Message: msg})
	}
	name := f.Food.Name

	// Allergies. Unknown allergy status is never treated as "no allergies".
	if r.AllergyStatus == "unknown" {
		add("ALLERGY_STATUS_UNKNOWN", "insufficient", "Add your allergies (or confirm you have none) in your profile so foods can be checked.")
	}
	for _, a := range r.Allergens {
		var contains, may []string
		for _, row := range f.Allergens {
			if row.Allergen != a {
				continue
			}
			where := "itself"
			if row.Via != "" {
				where = row.Via
			}
			if row.Presence == "contains" {
				contains = append(contains, where)
			} else {
				may = append(may, where)
			}
		}
		label := foods.AllergenNames[a]
		if label == "" {
			label = strings.ReplaceAll(a, "_", " ")
		}
		switch {
		case len(contains) > 0:
			add("CONTAINS_ALLERGEN", "exclude", fmt.Sprintf("%s contains %s (%s), which you must avoid.", name, strings.ToLower(label), viaText(contains)))
		case len(may) > 0:
			add("MAY_CONTAIN_ALLERGEN", "review", fmt.Sprintf("%s may contain %s (%s). Check the label or recipe before eating it.", name, strings.ToLower(label), viaText(may)))
		case slices.Contains(f.Food.Allergens, a):
			// Summary says present even though no row matched (should not happen); stay on the safe side.
			add("CONTAINS_ALLERGEN", "exclude", fmt.Sprintf("%s contains %s, which you must avoid.", name, strings.ToLower(label)))
		}
	}
	if len(r.Allergens) > 0 {
		switch f.Food.AllergenStatus {
		case "incomplete":
			add("ALLERGEN_DATA_INCOMPLETE", "insufficient", fmt.Sprintf("Allergen information for %s is incomplete, so it cannot be confirmed safe for your allergies.", name))
		case "derived":
			for _, a := range r.SevereAllergens {
				if !hasAllergen(f, a) {
					add("SEVERE_ALLERGY_REVIEW", "review", fmt.Sprintf("Allergen information for %s is derived from its typical recipe, not a verified label. With a severe %s allergy, confirm the ingredients yourself.",
						name, strings.ToLower(foods.AllergenNames[a])))
					break
				}
			}
		}
	}
	if text, reason, ok := r.TermMatch(f.Food); ok {
		add("RESTRICTED_INGREDIENT", "exclude", fmt.Sprintf("%s contains %q (your %s).", name, text, reason))
	}

	// Diet restrictions use the food's dietary attributes; an unknown attribute is insufficient data, not a pass.
	if r.Diet != "" {
		v, known := f.Attributes[r.Diet]
		switch {
		case known && !v:
			add("DIET_MISMATCH", "exclude", fmt.Sprintf("%s is not %s.", name, dietNames[r.Diet]))
		case !known && !impliedDiet(f, r.Diet):
			add("DIET_UNKNOWN", "insufficient", fmt.Sprintf("It is not recorded whether %s is %s.", name, dietNames[r.Diet]))
		}
	}
	for _, d := range r.Dietary {
		switch d {
		case "gluten_free", "dairy_free":
			// Enforced through the allergen rules above (wheat/gluten and milk).
		case "halal":
			v, known := f.Attributes[foods.AttrHalal]
			switch {
			case known && !v:
				add("NOT_HALAL", "exclude", fmt.Sprintf("%s is not halal.", name))
			case !known && slices.Contains(meatCategories, f.Food.RootCategory):
				add("HALAL_UNKNOWN", "review", fmt.Sprintf("Whether %s is halal depends on how the meat was sourced and prepared.", name))
			}
		case "low_sodium":
			switch {
			case f.SodiumMg == nil:
				add("SODIUM_UNKNOWN", "review", fmt.Sprintf("The sodium content of %s is not known.", name))
			case *f.SodiumMg > LowSodiumLimitMg:
				add("HIGH_SODIUM", "review", fmt.Sprintf("%s has %.0f mg sodium per 100 g, which is high for a low-sodium diet.", name, *f.SodiumMg))
			}
		case "other":
			add("OTHER_RESTRICTION", "info", "Your other dietary restriction is free text and cannot be checked automatically.")
		}
	}

	out.Status = foods.Eligible
	for _, eff := range []struct{ effect, status string }{{"exclude", foods.Excluded}, {"insufficient", foods.InsufficientData}, {"review", foods.RequiresReview}} {
		if slices.ContainsFunc(out.Reasons, func(x foods.EligibilityReason) bool { return x.Effect == eff.effect }) {
			out.Status = eff.status
			break
		}
	}
	return out
}

// impliedDiet: a vegan food is also vegetarian and pescatarian; a vegetarian food is also pescatarian.
func impliedDiet(f Facts, diet string) bool {
	switch diet {
	case "vegetarian":
		return f.Attributes["vegan"]
	case "pescatarian":
		return f.Attributes["vegan"] || f.Attributes["vegetarian"]
	}
	return false
}

func hasAllergen(f Facts, code string) bool {
	return slices.ContainsFunc(f.Allergens, func(a db.ListEffectiveAllergensRow) bool { return a.Allergen == code })
}

func viaText(where []string) string {
	slices.Sort(where)
	where = slices.Compact(where)
	parts := make([]string, 0, len(where))
	for _, w := range where {
		if w == "itself" {
			parts = append(parts, "listed for this food")
		} else {
			parts = append(parts, "via "+w)
		}
	}
	return strings.Join(parts, "; ")
}

// Checker loads the records and evaluates a batch of foods for one user.
type Checker struct{ Q *db.Queries }

func (c Checker) Check(ctx context.Context, userID uuid.UUID, fs []db.Food) (map[uuid.UUID]foods.Eligibility, error) {
	out := make(map[uuid.UUID]foods.Eligibility, len(fs))
	if len(fs) == 0 {
		return out, nil
	}
	ids := make([]uuid.UUID, len(fs))
	for i, f := range fs {
		ids[i] = f.ID
	}
	var r mealplans.Restrictions
	var allergens []db.ListEffectiveAllergensRow
	var attrs []db.FoodDietaryAttribute
	var sodium []db.ListNutrientAmountsRow
	err := database.Together(c.Q,
		database.Into(&r, func() (mealplans.Restrictions, error) { return mealplans.LoadRestrictions(ctx, c.Q, userID) }),
		database.Into(&allergens, func() ([]db.ListEffectiveAllergensRow, error) { return c.Q.ListEffectiveAllergens(ctx, ids) }),
		database.Into(&attrs, func() ([]db.FoodDietaryAttribute, error) { return c.Q.ListFoodDietaryAttributes(ctx, ids) }),
		database.Into(&sodium, func() ([]db.ListNutrientAmountsRow, error) {
			return c.Q.ListNutrientAmounts(ctx, db.ListNutrientAmountsParams{FoodIds: ids, NutrientCode: "sodium"})
		}))
	if err != nil {
		return nil, err
	}
	facts := make(map[uuid.UUID]*Facts, len(fs))
	for _, f := range fs {
		facts[f.ID] = &Facts{Food: f, Attributes: map[string]bool{}}
	}
	for _, a := range allergens {
		facts[a.FoodID].Allergens = append(facts[a.FoodID].Allergens, a)
	}
	for _, a := range attrs {
		facts[a.FoodID].Attributes[a.Attribute] = a.Value
	}
	for _, s := range sodium {
		v := s.Per100g
		facts[s.FoodID].SodiumMg = &v
	}
	for _, f := range fs {
		out[f.ID] = Evaluate(r, *facts[f.ID])
	}
	return out, nil
}
