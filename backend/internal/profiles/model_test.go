package profiles

import (
	"testing"
	"time"

	"github.com/nutriq/backend/internal/httpx"
)

func ptr[T any](v T) *T { return &v }

func noPrefix(s string) string { return s }

func TestDefaultSectionsValid(t *testing.T) {
	p := Default("Ada Obi")
	v := httpx.NewValidator()
	p.Personal.Validate(v, noPrefix, time.Now())
	p.Measurements.Validate(v, noPrefix)
	p.MealRoutine.Validate(v, noPrefix)
	p.Budget.Validate(v, noPrefix)
	p.Settings.Validate(v, noPrefix)
	if !v.Valid() {
		t.Fatalf("defaults invalid: %v", v.Err())
	}
	if p.AllergyStatus != "unknown" || p.FirstName != "Ada" {
		t.Fatalf("default allergy status %q first name %q", p.AllergyStatus, p.FirstName)
	}
}

func TestPersonalNigerianState(t *testing.T) {
	p := Default("Ada").Personal
	p.Region = ptr("la")
	p.Normalise()
	v := httpx.NewValidator()
	p.Validate(v, noPrefix, time.Now())
	if !v.Valid() || *p.Region != "LA" {
		t.Fatalf("Lagos rejected: %v", v.Err())
	}
	p.Region = ptr("XX")
	v = httpx.NewValidator()
	p.Validate(v, noPrefix, time.Now())
	if v.Valid() {
		t.Fatal("unknown Nigerian state accepted")
	}
	p.CountryCode, p.Region = "GH", ptr("Greater Accra")
	v = httpx.NewValidator()
	p.Validate(v, noPrefix, time.Now())
	if !v.Valid() {
		t.Fatalf("free-text region outside Nigeria rejected: %v", v.Err())
	}
	if len(NigerianStates) != 37 {
		t.Fatalf("want 36 states + FCT, got %d", len(NigerianStates))
	}
}

func TestAllergiesStatusRules(t *testing.T) {
	cases := []struct {
		name string
		a    Allergies
		ok   bool
	}{
		{"unknown cannot be submitted", Allergies{AllergyStatus: "unknown"}, false},
		{"none known with empty list", Allergies{AllergyStatus: "none_known"}, true},
		{"none known with an allergy", Allergies{AllergyStatus: "none_known", Allergies: []Allergy{{Allergen: "peanut"}}}, false},
		{"has allergies but empty", Allergies{AllergyStatus: "has_allergies"}, false},
		{"custom needs a name", Allergies{AllergyStatus: "has_allergies", Allergies: []Allergy{{Allergen: "custom"}}}, false},
		{"custom with name", Allergies{AllergyStatus: "has_allergies", Allergies: []Allergy{{Allergen: "custom", CustomName: ptr("Sesame"), Severity: "severe"}}}, true},
		{"duplicate", Allergies{AllergyStatus: "has_allergies", Allergies: []Allergy{{Allergen: "egg"}, {Allergen: "egg"}}}, false},
	}
	for _, c := range cases {
		c.a.Normalise()
		v := httpx.NewValidator()
		c.a.Validate(v, noPrefix)
		if v.Valid() != c.ok {
			t.Errorf("%s: valid=%v want %v (%v)", c.name, v.Valid(), c.ok, v.Err())
		}
	}
}

func TestRestrictionsAreSeparateFromAllergies(t *testing.T) {
	r := DietaryRestrictions{DietaryRestrictions: []DietaryRestriction{{Restriction: "halal"}, {Restriction: "gluten_free"}}}
	v := httpx.NewValidator()
	r.Validate(v, noPrefix)
	if !v.Valid() {
		t.Fatalf("restrictions rejected: %v", v.Err())
	}
	bad := DietaryRestrictions{DietaryRestrictions: []DietaryRestriction{{Restriction: "peanut"}}}
	v = httpx.NewValidator()
	bad.Validate(v, noPrefix)
	if v.Valid() {
		t.Fatal("an allergen was accepted as a dietary restriction")
	}
}

func TestMealRoutine(t *testing.T) {
	m := Default("A").MealRoutine
	m.MealFrequency = ptr(int16(2))
	m.MealSlots = DefaultSlots(2)
	v := httpx.NewValidator()
	m.Validate(v, noPrefix)
	if !v.Valid() {
		t.Fatalf("two meals rejected: %v", v.Err())
	}
	m.MealFrequency = ptr(int16(4))
	v = httpx.NewValidator()
	m.Validate(v, noPrefix)
	if v.Valid() {
		t.Fatal("frequency/slot mismatch accepted")
	}
	m.MealFrequency, m.MealSlots = nil, []MealSlotConfig{{"custom", "Pre-gym", "17:00", true}}
	v = httpx.NewValidator()
	m.Validate(v, noPrefix)
	if !v.Valid() {
		t.Fatalf("custom schedule rejected: %v", v.Err())
	}
}

func TestBudget(t *testing.T) {
	b := Budget{Currency: "ngn", BudgetPeriod: ptr("monthly"), BudgetAmount: ptr(60000.0), BudgetMinAmount: ptr(40000.0)}
	b.Normalise()
	v := httpx.NewValidator()
	b.Validate(v, noPrefix)
	if !v.Valid() || b.Currency != "NGN" {
		t.Fatalf("monthly range rejected: %v", v.Err())
	}
	b.BudgetMinAmount = ptr(70000.0)
	v = httpx.NewValidator()
	b.Validate(v, noPrefix)
	if v.Valid() {
		t.Fatal("min above max accepted")
	}
	b = Budget{Currency: "NGN", BudgetAmount: ptr(4000.0)}
	v = httpx.NewValidator()
	b.Validate(v, noPrefix)
	if v.Valid() {
		t.Fatal("amount without period accepted")
	}
}

func TestDefaultSlots(t *testing.T) {
	for n := 2; n <= 5; n++ {
		if c := enabledCount(DefaultSlots(n)); c != n {
			t.Fatalf("DefaultSlots(%d) enabled %d", n, c)
		}
	}
}

func TestChangedFields(t *testing.T) {
	a := Goals{Goal: ptr("lose_weight"), SecondaryGoals: []string{}}
	b := Goals{Goal: ptr("lose_weight"), SecondaryGoals: []string{"hydration"}, GoalDescription: ptr("x")}
	got := changedFields(&a, &b)
	if len(got) != 2 || got[0] != "goal_description" || got[1] != "secondary_goals" {
		t.Fatalf("changed = %v", got)
	}
}
