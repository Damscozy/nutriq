package eligibility

import (
	"testing"

	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods"
	"github.com/nutriq/backend/internal/mealplans"
)

func restrictions(src mealplans.Source) mealplans.Restrictions { return mealplans.NewRestrictions(src) }

func food(name string, allergenStatus string, allergens ...string) db.Food {
	return db.Food{Name: name, Slug: name, AllergenStatus: allergenStatus, Allergens: allergens, RootCategory: "prepared_meals"}
}

func row(allergen, presence, via string) db.ListEffectiveAllergensRow {
	return db.ListEffectiveAllergensRow{Allergen: allergen, Presence: presence, Via: via}
}

func codes(e foods.Eligibility) []string {
	out := []string{}
	for _, r := range e.Reasons {
		out = append(out, r.Code)
	}
	return out
}

func TestUnknownAllergyStatusIsInsufficientData(t *testing.T) {
	e := Evaluate(restrictions(mealplans.Source{AllergyStatus: "unknown"}), Facts{Food: food("Rice", "derived"), Attributes: map[string]bool{}})
	if e.Status != foods.InsufficientData {
		t.Fatalf("got %s %v", e.Status, codes(e))
	}
}

func TestNoAllergiesAndNoRestrictionsIsEligible(t *testing.T) {
	e := Evaluate(restrictions(mealplans.Source{AllergyStatus: "none_known"}), Facts{Food: food("Rice", "incomplete"), Attributes: map[string]bool{}})
	if e.Status != foods.Eligible {
		t.Fatalf("got %s %v", e.Status, codes(e))
	}
}

func TestIngredientLevelAllergenExcludes(t *testing.T) {
	r := restrictions(mealplans.Source{AllergyStatus: "has_allergies", Allergies: []mealplans.AllergySource{{Allergen: "peanut", Severity: "mild"}}})
	f := Facts{Food: food("Groundnut soup", "derived", "peanut"), Allergens: []db.ListEffectiveAllergensRow{row("peanut", "contains", "Groundnut paste")}, Attributes: map[string]bool{}}
	e := Evaluate(r, f)
	if e.Status != foods.Excluded || e.Reasons[0].Code != "CONTAINS_ALLERGEN" {
		t.Fatalf("got %s %v", e.Status, codes(e))
	}
}

func TestMayContainNeedsReview(t *testing.T) {
	r := restrictions(mealplans.Source{AllergyStatus: "has_allergies", Allergies: []mealplans.AllergySource{{Allergen: "shellfish"}}})
	f := Facts{Food: food("Yam porridge", "derived", "shellfish"), Allergens: []db.ListEffectiveAllergensRow{row("shellfish", "may_contain", "")}, Attributes: map[string]bool{}}
	if e := Evaluate(r, f); e.Status != foods.RequiresReview {
		t.Fatalf("got %s %v", e.Status, codes(e))
	}
}

func TestIncompleteAllergenDataIsNeverSafe(t *testing.T) {
	r := restrictions(mealplans.Source{AllergyStatus: "has_allergies", Allergies: []mealplans.AllergySource{{Allergen: "egg"}}})
	f := Facts{Food: food("Imported pie", "incomplete"), Attributes: map[string]bool{}}
	if e := Evaluate(r, f); e.Status != foods.InsufficientData {
		t.Fatalf("got %s %v", e.Status, codes(e))
	}
}

func TestSevereAllergyWithDerivedDataNeedsReview(t *testing.T) {
	r := restrictions(mealplans.Source{AllergyStatus: "has_allergies", Allergies: []mealplans.AllergySource{{Allergen: "peanut", Severity: "severe"}}})
	f := Facts{Food: food("Jollof rice", "derived"), Attributes: map[string]bool{}}
	if e := Evaluate(r, f); e.Status != foods.RequiresReview {
		t.Fatalf("got %s %v", e.Status, codes(e))
	}
	f.Food.AllergenStatus = "complete"
	if e := Evaluate(r, f); e.Status != foods.Eligible {
		t.Fatalf("complete data: got %s %v", e.Status, codes(e))
	}
}

func TestDietUsesAttributesAndUnknownIsInsufficient(t *testing.T) {
	r := restrictions(mealplans.Source{AllergyStatus: "none_known", Dietary: []string{"vegetarian"}})
	cases := []struct {
		attrs map[string]bool
		want  string
	}{
		{map[string]bool{"vegetarian": true}, foods.Eligible},
		{map[string]bool{"vegan": true}, foods.Eligible},
		{map[string]bool{"vegetarian": false}, foods.Excluded},
		{map[string]bool{}, foods.InsufficientData},
	}
	for _, c := range cases {
		if e := Evaluate(r, Facts{Food: food("Dish", "derived"), Attributes: c.attrs}); e.Status != c.want {
			t.Errorf("%v: got %s %v", c.attrs, e.Status, codes(e))
		}
	}
}

func TestDairyFreeRestrictionUsesAllergenRecords(t *testing.T) {
	// A dairy-free restriction is enforced through the structured milk allergen records, not by name matching only.
	r := restrictions(mealplans.Source{AllergyStatus: "none_known", Dietary: []string{"dairy_free"}})
	f := Facts{Food: food("Yoghurt", "derived", "milk"), Allergens: []db.ListEffectiveAllergensRow{row("milk", "contains", "")}, Attributes: map[string]bool{}}
	if e := Evaluate(r, f); e.Status != foods.Excluded {
		t.Fatalf("got %s %v", e.Status, codes(e))
	}
}

func TestHalalAndLowSodium(t *testing.T) {
	r := restrictions(mealplans.Source{AllergyStatus: "none_known", Dietary: []string{"halal", "low_sodium"}})
	meat := food("Suya", "derived")
	meat.RootCategory = "meat_poultry"
	high := 900.0
	e := Evaluate(r, Facts{Food: meat, Attributes: map[string]bool{}, SodiumMg: &high})
	if e.Status != foods.RequiresReview || len(e.Reasons) != 2 {
		t.Fatalf("got %s %v", e.Status, codes(e))
	}
	e = Evaluate(r, Facts{Food: food("Bacon roll", "derived"), Attributes: map[string]bool{"halal": false}, SodiumMg: &high})
	if e.Status != foods.Excluded {
		t.Fatalf("got %s %v", e.Status, codes(e))
	}
	low := 10.0
	e = Evaluate(r, Facts{Food: food("Rice", "derived"), Attributes: map[string]bool{}, SodiumMg: &low})
	if e.Status != foods.Eligible {
		t.Fatalf("got %s %v", e.Status, codes(e))
	}
}

func TestExclusionTermMatchesIngredients(t *testing.T) {
	r := restrictions(mealplans.Source{AllergyStatus: "none_known", Prefs: db.Preference{ExcludedIngredients: []string{"ogbono"}}})
	f := food("Draw soup", "derived")
	f.Ingredients = []string{"ogbono seeds", "palm oil"}
	if e := Evaluate(r, Facts{Food: f, Attributes: map[string]bool{}}); e.Status != foods.Excluded {
		t.Fatalf("got %s %v", e.Status, codes(e))
	}
}
