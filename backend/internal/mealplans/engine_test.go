package mealplans

import (
	"math"
	"math/rand/v2"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods"
	"github.com/nutriq/backend/internal/nutrition"
	"github.com/nutriq/backend/internal/profiles"
)

func catalogue(t *testing.T) []db.Food {
	t.Helper()
	params, err := foods.SeedParams()
	if err != nil {
		t.Fatal(err)
	}
	out := make([]db.Food, len(params))
	for i, p := range params {
		out[i] = db.Food{ID: uuid.New(), Slug: p.Slug, Name: p.Name, LocalNames: p.LocalNames, Category: p.Category,
			Ingredients: p.Ingredients, ServingSizeG: p.ServingSizeG, ServingDescription: p.ServingDescription,
			Kcal100g: p.Kcal100g, Protein100g: p.Protein100g, Carbs100g: p.Carbs100g, Fat100g: p.Fat100g,
			DietTags: p.DietTags, Allergens: p.Allergens, MealRoles: p.MealRoles, PriceAmount: p.PriceAmount,
			PriceCurrency: p.PriceCurrency, PricePerG: p.PricePerG, VerificationStatus: p.VerificationStatus}
	}
	return out
}

func bySlug(fs []db.Food, slug string) db.Food {
	for _, f := range fs {
		if f.Slug == slug {
			return f
		}
	}
	panic("no food " + slug)
}

var targets2000 = nutrition.Targets{Macros: nutrition.Macros{Calories: 2000, ProteinG: 90, CarbsG: 250, FatG: 62}, Method: "mifflin_st_jeor", Complete: true}

func ptr[T any](v T) *T { return &v }

func newEngine(t *testing.T, diet *string, prefs db.Preference, seed uint64) (*Engine, []db.Food) {
	all := catalogue(t)
	r := NewRestrictions(diet, prefs)
	return &Engine{Foods: filter(all, r.Allowed), R: r, Targets: targets2000, Rand: rand.New(rand.NewPCG(seed, 1))}, all
}

func dates(n int) []time.Time {
	start := time.Date(2026, 12, 14, 0, 0, 0, 0, time.UTC)
	out := make([]time.Time, n)
	for i := range out {
		out[i] = start.AddDate(0, 0, i)
	}
	return out
}

func TestRestrictionsMatchAllergensAndText(t *testing.T) {
	all := catalogue(t)
	r := NewRestrictions(nil, db.Preference{Allergies: []string{"peanuts"}, Intolerances: []string{"lactose"}, ExcludedIngredients: []string{"beans"}})
	cases := map[string]bool{
		"groundnuts-roasted":     false, // canonical peanut via alias
		"beef-suya":              false, // suya spice contains peanut
		"milk-whole":             false, // lactose -> milk
		"yoghurt-plain":          false,
		"beans-porridge":         false, // free-text exclusion
		"moi-moi":                false, // made from beans
		"white-rice-boiled":      true,
		"chicken-breast-grilled": true,
	}
	for slug, want := range cases {
		if got := r.Violation(bySlug(all, slug)) == ""; got != want {
			t.Errorf("%s allowed=%v want %v (%s)", slug, got, want, r.Violation(bySlug(all, slug)))
		}
	}
	vegan := NewRestrictions(ptr("vegan"), db.Preference{})
	if vegan.Violation(bySlug(all, "egg-boiled")) == "" || vegan.Violation(bySlug(all, "beans-boiled")) != "" {
		t.Error("vegan diet filter is wrong")
	}
	if NewRestrictions(ptr("omnivore"), db.Preference{}).HasAnyHard {
		t.Error("omnivore should have no hard restriction")
	}
}

func TestEnginePlanRespectsRestrictionsAndTargets(t *testing.T) {
	for _, tc := range []struct {
		name  string
		diet  *string
		prefs db.Preference
	}{
		{"omnivore", ptr("omnivore"), db.Preference{}},
		{"vegan", ptr("vegan"), db.Preference{}},
		{"pescatarian-peanut-gluten", ptr("pescatarian"), db.Preference{Allergies: []string{"peanut"}, Intolerances: []string{"gluten"}}},
		{"no-fish-no-shellfish", nil, db.Preference{Allergies: []string{"fish", "shellfish"}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, _ := newEngine(t, tc.diet, tc.prefs, 42)
			slots := profiles.DefaultSlots(5)
			meals, err := e.Plan(dates(7), slots)
			if err != nil {
				t.Fatal(err)
			}
			if len(meals) != 7*5 {
				t.Fatalf("got %d meals", len(meals))
			}
			daily := map[time.Time]nutrition.Macros{}
			for _, m := range meals {
				if len(m.Items) == 0 || m.Name == "" || m.Reason == "" {
					t.Fatalf("incomplete meal %+v", m)
				}
				for _, it := range m.Items {
					if v := e.R.Violation(it.Food); v != "" {
						t.Fatalf("restriction violated: %s", v)
					}
					if it.Grams < minPortionG || it.Grams > maxPortionG {
						t.Fatalf("portion out of bounds: %v g %s", it.Grams, it.Food.Slug)
					}
				}
				daily[m.Date] = daily[m.Date].Add(m.Totals())
			}
			for d, tot := range daily {
				dev := math.Abs(tot.Calories-2000) / 2000
				if dev > calorieTolerance {
					t.Errorf("%s: %0.f kcal is %.0f%% off target", d.Format(time.DateOnly), tot.Calories, dev*100)
				}
			}
		})
	}
}

func TestEngineDeterministicAndVaried(t *testing.T) {
	e1, _ := newEngine(t, nil, db.Preference{}, 7)
	e2, _ := newEngine(t, nil, db.Preference{}, 7)
	slots := profiles.DefaultSlots(3)
	a, _ := e1.Plan(dates(3), slots)
	b, _ := e2.Plan(dates(3), slots)
	for i := range a {
		if a[i].Name != b[i].Name {
			t.Fatal("same seed must give the same plan")
		}
	}
	// Lunch should not be identical on consecutive days.
	if a[1].Name == a[4].Name && a[4].Name == a[7].Name {
		t.Errorf("no variety across days: %s", a[1].Name)
	}
}

func TestEngineMonthlyRepeatsSevenDayRotation(t *testing.T) {
	e, _ := newEngine(t, nil, db.Preference{}, 3)
	meals, err := e.Plan(dates(30), profiles.DefaultSlots(3))
	if err != nil {
		t.Fatal(err)
	}
	if len(meals) != 90 {
		t.Fatalf("got %d", len(meals))
	}
	if meals[0].Name != meals[21].Name || !meals[21].Date.Equal(dates(30)[7]) {
		t.Errorf("day 8 should repeat day 1: %q vs %q", meals[0].Name, meals[21].Name)
	}
}

func TestEngineSwallowComesWithSoup(t *testing.T) {
	for seed := uint64(0); seed < 40; seed++ {
		e, _ := newEngine(t, nil, db.Preference{}, seed)
		meals, _ := e.Plan(dates(2), profiles.DefaultSlots(3))
		for _, m := range meals {
			hasSwallow, hasSoup := false, false
			for _, it := range m.Items {
				hasSwallow = hasSwallow || it.Food.Category == "swallows"
				hasSoup = hasSoup || has(it.Food, "soup")
			}
			if hasSwallow && !hasSoup {
				t.Fatalf("swallow without soup: %s", m.Name)
			}
		}
	}
}

func TestEngineNotEnoughFoods(t *testing.T) {
	e, _ := newEngine(t, nil, db.Preference{}, 1)
	e.Foods = nil
	if _, err := e.Plan(dates(1), profiles.DefaultSlots(3)); err == nil {
		t.Fatal("expected ErrNotEnoughFoods")
	}
}

func TestSubstitutePortionMatchesCaloriesAndProtein(t *testing.T) {
	all := catalogue(t)
	rice, yam := bySlug(all, "white-rice-boiled"), bySlug(all, "yam-boiled")
	g := SubstitutePortion(rice, 200, yam, "calories")
	if math.Abs(g*yam.Kcal100g/100-200*rice.Kcal100g/100) > 10 {
		t.Errorf("calorie match off: %v g", g)
	}
	chicken, tilapia := bySlug(all, "chicken-breast-grilled"), bySlug(all, "tilapia-grilled")
	g = SubstitutePortion(chicken, 120, tilapia, "protein")
	if math.Abs(g*tilapia.Protein100g/100-120*chicken.Protein100g/100) > 2 {
		t.Errorf("protein match off: %v g", g)
	}
	if g := SubstitutePortion(rice, 600, bySlug(all, "cucumber-raw"), "calories"); g != maxPortionG {
		t.Errorf("expected clamp to %v, got %v", maxPortionG, g)
	}
}

func TestValidateFlagsViolationsAndCalories(t *testing.T) {
	all := catalogue(t)
	peanut := bySlug(all, "groundnuts-roasted")
	rice := bySlug(all, "white-rice-boiled")
	m1 := db.Meal{ID: uuid.New(), Name: "Snack", Date: dates(1)[0]}
	m2 := db.Meal{ID: uuid.New(), Name: "Lunch", Date: dates(1)[0]}
	in := ValidationInput{
		Meals: []db.Meal{m1, m2},
		Items: map[uuid.UUID][]db.MealItem{
			m1.ID: {{ID: uuid.New(), MealID: m1.ID, FoodID: peanut.ID, Grams: 30}},
			m2.ID: {{ID: uuid.New(), MealID: m2.ID, FoodID: rice.ID, Grams: 200}},
		},
		Foods:   map[uuid.UUID]db.Food{peanut.ID: peanut, rice.ID: rice},
		R:       NewRestrictions(nil, db.Preference{Allergies: []string{"peanut"}}),
		Targets: targets2000,
		Budget:  &Budget{Daily: 10, Currency: "NGN"},
		Now:     time.Now(),
	}
	v := Validate(in)
	if v.Valid {
		t.Fatal("expected invalid plan")
	}
	codes := map[string]string{}
	for _, is := range v.Issues {
		codes[is.Code] = is.Severity
	}
	for code, sev := range map[string]string{"RESTRICTION_VIOLATION": "error", "CALORIES_OUT_OF_RANGE": "error", "OVER_BUDGET": "warning", "UNVERIFIED_NUTRITION": "warning", "LOW_PROTEIN": "warning"} {
		if codes[code] != sev {
			t.Errorf("expected %s %s, got %v", sev, code, codes)
		}
	}
	if v.Issues[0].Severity != "error" {
		t.Error("errors should be listed first")
	}
	// Without restrictions/targets/budget the same plan only carries informational warnings.
	in.R, in.Targets, in.Budget = NewRestrictions(nil, db.Preference{}), nutrition.Targets{}, nil
	if v := Validate(in); !v.Valid {
		t.Errorf("expected valid, got %+v", v.Issues)
	}
}

func TestHouseholdMeasureAndName(t *testing.T) {
	all := catalogue(t)
	rice := bySlug(all, "white-rice-boiled")
	hm := HouseholdMeasure(rice, rice.ServingSizeG*1.5)
	if hm == nil || !strings.Contains(*hm, "1.5 ×") {
		t.Errorf("household measure: %v", hm)
	}
	n := mealName([]PlannedItem{{Food: rice}, {Food: bySlug(all, "chicken-stew")}, {Food: bySlug(all, "spinach-boiled")}})
	if !strings.Contains(n, " with ") || !strings.Contains(n, " and ") {
		t.Errorf("name: %s", n)
	}
}
