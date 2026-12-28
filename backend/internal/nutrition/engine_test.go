package nutrition

import (
	"encoding/json"
	"errors"
	"math"
	"strings"
	"testing"

	"github.com/google/uuid"
)

var src = uuid.MustParse("00000000-0000-0000-0000-0000000000aa")

func val(a float64, status string) Value {
	basis := "measured"
	if status == "pending_review" {
		basis = "estimated"
	}
	return Value{Amount: a, PerQuantity: 100, PerUnit: "g", Basis: basis, VerificationStatus: status, SourceID: src}
}

// rice mirrors USDA SR Legacy 20045 (cooked white rice) and its 1 cup = 158 g portion.
func rice() FoodData {
	return FoodData{ID: uuid.MustParse("00000000-0000-0000-0000-000000000001"), Name: "White rice",
		Nutrients: map[string]Value{"energy_kcal": val(130, "verified"), "protein": val(2.69, "verified"),
			"carbohydrate": val(28.17, "verified"), "fat": val(0.28, "verified"), "fibre": val(0.4, "verified"), "iron": val(1.2, "verified")},
		Servings: []Serving{{ID: uuid.MustParse("00000000-0000-0000-0000-0000000000c1"), Label: "1 cup", Quantity: 1, Unit: "cup", Grams: 158}}}
}

func plantain() FoodData {
	return FoodData{ID: uuid.MustParse("00000000-0000-0000-0000-000000000002"), Name: "Plantain",
		Nutrients: map[string]Value{"energy_kcal": val(122, "verified"), "protein": val(1.3, "verified"), "carbohydrate": val(31.89, "verified"), "fat": val(0.37, "verified")},
		Servings: []Serving{
			{ID: uuid.MustParse("00000000-0000-0000-0000-0000000000d1"), Label: "1 medium", Quantity: 1, Unit: "piece", Grams: 179, IsDefault: true},
			{ID: uuid.MustParse("00000000-0000-0000-0000-0000000000d2"), Label: "1 large", Quantity: 1, Unit: "piece", Grams: 220},
			{ID: uuid.MustParse("00000000-0000-0000-0000-0000000000d3"), Label: "1 cup, sliced", Quantity: 1, Unit: "cup", Grams: 148},
		}}
}

func egusi() FoodData {
	return FoodData{ID: uuid.MustParse("00000000-0000-0000-0000-000000000003"), Name: "Egusi soup",
		Nutrients: map[string]Value{"energy_kcal": val(210, "pending_review"), "protein": val(9, "pending_review"), "carbohydrate": val(5, "pending_review"), "fat": val(17, "pending_review")},
		Servings:  []Serving{{ID: uuid.MustParse("00000000-0000-0000-0000-0000000000e1"), Label: "1 bowl", Quantity: 1, Unit: "bowl", Grams: 200, IsDefault: true}}}
}

func ogbono() FoodData {
	return FoodData{ID: uuid.MustParse("00000000-0000-0000-0000-000000000004"), Name: "Ogbono soup", Nutrients: map[string]Value{},
		Servings: []Serving{{ID: uuid.New(), Label: "1 bowl", Quantity: 1, Unit: "bowl", Grams: 200, IsDefault: true}}}
}

func catalogue(fs ...FoodData) map[uuid.UUID]FoodData {
	m := map[uuid.UUID]FoodData{}
	for _, f := range fs {
		m[f.ID] = f
	}
	return m
}

func total(t *testing.T, r Result, code string) Amount {
	t.Helper()
	for _, a := range r.Totals {
		if a.Code == code {
			return a
		}
	}
	t.Fatalf("no total for %s", code)
	return Amount{}
}

func hasWarning(r []Warning, code string) bool {
	for _, w := range r {
		if w.Code == code {
			return true
		}
	}
	return false
}

func TestGramsScaleFromPer100(t *testing.T) {
	r, err := CalculateItems(DefaultNutrients, []Item{{FoodID: rice().ID, Quantity: 250, Unit: "g"}}, catalogue(rice()))
	if err != nil {
		t.Fatal(err)
	}
	// 130 kcal/100 g × 2.5 = 325; protein 2.69 × 2.5 = 6.725 → 6.7
	if got := total(t, r, "energy_kcal").Amount; got != 325 {
		t.Fatalf("energy %v", got)
	}
	if got := total(t, r, "protein").Amount; got != 6.7 {
		t.Fatalf("protein %v", got)
	}
	if !r.Verified || r.Items[0].Grams != 250 {
		t.Fatalf("verified=%v grams=%v", r.Verified, r.Items[0].Grams)
	}
}

func TestMassUnitsConvertUniversally(t *testing.T) {
	cases := map[string]float64{"kg": 1000, "oz": 28.349523125, "lb": 453.59237, "G": 1}
	for u, g := range cases {
		grams, _, _, err := ResolveGrams(rice(), Item{Quantity: 1, Unit: u})
		if err != nil || math.Abs(grams-g) > 1e-9 {
			t.Errorf("%s: %v %v", u, grams, err)
		}
	}
}

func TestServingIDUsesFoodSpecificWeight(t *testing.T) {
	id := rice().Servings[0].ID
	r, err := CalculateItems(DefaultNutrients, []Item{{FoodID: rice().ID, Quantity: 1.5, ServingID: &id}}, catalogue(rice()))
	if err != nil {
		t.Fatal(err)
	}
	if r.Items[0].Grams != 237 { // 1.5 × 158
		t.Fatalf("grams %v", r.Items[0].Grams)
	}
	if got := total(t, r, "energy_kcal").Amount; got != 308 { // 130 × 2.37 = 308.1
		t.Fatalf("energy %v", got)
	}
}

func TestServingFromAnotherFoodIsRejected(t *testing.T) {
	other := plantain().Servings[0].ID
	_, err := CalculateItems(DefaultNutrients, []Item{{FoodID: rice().ID, Quantity: 1, ServingID: &other}}, catalogue(rice(), plantain()))
	var ie *ItemError
	if !errors.As(err, &ie) || ie.Index != 0 {
		t.Fatalf("want item error, got %v", err)
	}
}

func TestVolumeUsesFoodSpecificDensity(t *testing.T) {
	// 1 cup of rice is 158 g, so 1 tbsp is 158 / 16 = 9.875 g (US cup = 16 tbsp).
	g, how, _, err := ResolveGrams(rice(), Item{Quantity: 1, Unit: "tbsp"})
	if err != nil {
		t.Fatal(err)
	}
	if math.Abs(g-158.0/16) > 0.01 {
		t.Fatalf("tbsp grams %v", g)
	}
	if !strings.Contains(how, "density") {
		t.Fatalf("conversion note %q", how)
	}
	// An exact cup record is used directly.
	g, _, _, _ = ResolveGrams(rice(), Item{Quantity: 2, Unit: "cup"})
	if g != 316 {
		t.Fatalf("2 cups %v", g)
	}
}

func TestNoUniversalCupOrPiece(t *testing.T) {
	// Egusi soup has no volume record: a cup cannot be guessed.
	if _, _, _, err := ResolveGrams(egusi(), Item{Quantity: 1, Unit: "cup"}); err == nil {
		t.Fatal("cup should not convert without a volume record")
	}
	// Rice has no piece record.
	if _, _, _, err := ResolveGrams(rice(), Item{Quantity: 1, Unit: "piece"}); err == nil {
		t.Fatal("piece should not convert without a piece record")
	}
	if _, _, _, err := ResolveGrams(rice(), Item{Quantity: 1, Unit: "spoonful"}); err == nil {
		t.Fatal("unknown unit should fail")
	}
}

func TestAmbiguousCountUnitUsesDefaultAndWarns(t *testing.T) {
	g, _, w, err := ResolveGrams(plantain(), Item{Quantity: 2, Unit: "piece"})
	if err != nil {
		t.Fatal(err)
	}
	if g != 358 || w == nil || w.Code != "ASSUMED_SERVING" {
		t.Fatalf("grams %v warning %+v", g, w)
	}
}

func TestQualifiedVolumeRecordStillGivesDensity(t *testing.T) {
	// Plantain only has "1 cup, sliced": a plain cup request derives density from it and says so.
	g, how, _, err := ResolveGrams(plantain(), Item{Quantity: 1, Unit: "cup"})
	if err != nil || g != 148 || !strings.Contains(how, "cup, sliced") {
		t.Fatalf("%v %q %v", g, how, err)
	}
}

func TestPlainLabels(t *testing.T) {
	cases := map[string]bool{"1 cup": true, "1 cup (8 fl oz)": true, "0.5 cup": true, "1 cup, chopped": false, "1 cup slices": false, "2 tbsp": true}
	for label, want := range cases {
		unit := "cup"
		if strings.Contains(label, "tbsp") {
			unit = "tbsp"
		}
		if got := plainLabel(&Serving{Label: label, Unit: unit}); got != want {
			t.Errorf("%q: %v", label, got)
		}
	}
}

func TestInvalidQuantities(t *testing.T) {
	for _, q := range []float64{0, -1, math.NaN(), math.Inf(1)} {
		if _, err := CalculateItems(DefaultNutrients, []Item{{FoodID: rice().ID, Quantity: q, Unit: "g"}}, catalogue(rice())); err == nil {
			t.Errorf("quantity %v accepted", q)
		}
	}
	_, err := CalculateItems(DefaultNutrients, []Item{{FoodID: rice().ID, Quantity: 25, Unit: "kg"}}, catalogue(rice()))
	if err == nil || !strings.Contains(err.Error(), "maximum") {
		t.Fatalf("oversized portion: %v", err)
	}
	if _, err := CalculateItems(DefaultNutrients, []Item{{FoodID: uuid.New(), Quantity: 1}}, catalogue(rice())); err == nil {
		t.Fatal("unknown food accepted")
	}
}

func TestMissingDataIsReportedNotZeroed(t *testing.T) {
	r, err := CalculateItems(DefaultNutrients, []Item{
		{FoodID: rice().ID, Quantity: 100, Unit: "g"},
		{FoodID: plantain().ID, Quantity: 100, Unit: "g"},
		{FoodID: ogbono().ID, Quantity: 1, Unit: "bowl"},
	}, catalogue(rice(), plantain(), ogbono()))
	if err != nil {
		t.Fatal(err)
	}
	if r.Complete {
		t.Fatal("result should be incomplete")
	}
	e := total(t, r, "energy_kcal")
	if e.Amount != 252 || e.Complete == nil || *e.Complete || e.MissingItems != 1 {
		t.Fatalf("energy %+v", e)
	}
	fib := total(t, r, "fibre") // only rice has fibre
	if fib.MissingItems != 2 || fib.Amount != 0.4 {
		t.Fatalf("fibre %+v", fib)
	}
	for _, a := range r.Totals {
		if a.Code == "vitamin_d" {
			t.Fatal("a nutrient nobody has must not be reported as 0")
		}
	}
	for _, code := range []string{"NO_NUTRITION_DATA", "PARTIAL_TOTAL", "NUTRIENT_UNAVAILABLE"} {
		if !hasWarning(r.Warnings, code) {
			t.Errorf("missing warning %s", code)
		}
	}
}

func TestEstimatesAreFlagged(t *testing.T) {
	r, err := CalculateItems(DefaultNutrients, []Item{{FoodID: egusi().ID, Quantity: 1, Unit: "bowl"}}, catalogue(egusi()))
	if err != nil {
		t.Fatal(err)
	}
	if r.Verified || !hasWarning(r.Warnings, "ESTIMATED_VALUES") {
		t.Fatalf("estimate not flagged: %+v", r)
	}
	if r.Items[0].Nutrients[0].Basis != "estimated" {
		t.Fatal("basis not carried through")
	}
}

func TestDeterministic(t *testing.T) {
	items := []Item{{FoodID: rice().ID, Quantity: 133.3, Unit: "g"}, {FoodID: plantain().ID, Quantity: 1, Unit: "piece"}, {FoodID: egusi().ID, Quantity: 0.75, Unit: "bowl"}}
	cat := catalogue(rice(), plantain(), egusi(), ogbono())
	first, _ := CalculateItems(DefaultNutrients, items, cat)
	want, _ := json.Marshal(first)
	for i := 0; i < 50; i++ {
		r, _ := CalculateItems(DefaultNutrients, items, cat)
		got, _ := json.Marshal(r)
		if string(got) != string(want) {
			t.Fatalf("run %d differs", i)
		}
	}
}

func TestTotalsRoundOnceFromRawValues(t *testing.T) {
	// Three portions of 0.28 g fat/100 g × 50 g = 0.14 each; rounding each would give 0.1 × 3 = 0.3,
	// rounding the raw sum gives 0.42 → 0.4.
	items := []Item{{FoodID: rice().ID, Quantity: 50, Unit: "g"}, {FoodID: rice().ID, Quantity: 50, Unit: "g"}, {FoodID: rice().ID, Quantity: 50, Unit: "g"}}
	r, _ := CalculateItems(DefaultNutrients, items, catalogue(rice()))
	if got := total(t, r, "fat").Amount; got != 0.4 {
		t.Fatalf("fat %v", got)
	}
}

func TestPerMlValuesUseDensity(t *testing.T) {
	milk := FoodData{ID: uuid.New(), Name: "Milk",
		Nutrients: map[string]Value{"energy_kcal": {Amount: 63, PerQuantity: 100, PerUnit: "ml", Basis: "label", VerificationStatus: "verified", SourceID: src}},
		Servings:  []Serving{{ID: uuid.New(), Label: "1 cup", Quantity: 1, Unit: "cup", Grams: 244}}}
	// 250 ml = 250 × (244 / 236.588) g; energy is per 100 ml → 63 × 2.5 = 157.5 → 158.
	r, err := CalculateItems(DefaultNutrients, []Item{{FoodID: milk.ID, Quantity: 250, Unit: "ml"}}, catalogue(milk))
	if err != nil {
		t.Fatal(err)
	}
	if got := total(t, r, "energy_kcal").Amount; got != 158 {
		t.Fatalf("energy %v", got)
	}
}

func TestRecipeAggregationAndScaling(t *testing.T) {
	cooked := 600.0
	four := 4.0
	in := RecipeInput{Servings: 2, CookedWeightG: &cooked, ScaleToServings: &four, Items: []Item{
		{FoodID: rice().ID, Quantity: 300, Unit: "g"},
		{FoodID: plantain().ID, Quantity: 1, Unit: "piece"},
	}}
	r, err := CalculateRecipe(DefaultNutrients, in, catalogue(rice(), plantain()))
	if err != nil {
		t.Fatal(err)
	}
	// Batch energy: 390 + 122 × 1.79 = 608.38 → 608; per serving 304.19 → 304; per 100 g cooked 101.4 → 101.
	if got := total(t, r.Batch, "energy_kcal").Amount; got != 608 {
		t.Fatalf("batch %v", got)
	}
	ps := map[string]float64{}
	for _, a := range r.PerServing {
		ps[a.Code] = a.Amount
	}
	if ps["energy_kcal"] != 304 {
		t.Fatalf("per serving %v", ps["energy_kcal"])
	}
	if r.Per100gBase != "cooked_weight" || r.Per100g[0].Amount != 101 {
		t.Fatalf("per 100 g %v %v", r.Per100gBase, r.Per100g[0].Amount)
	}
	if r.Scaled == nil || r.Scaled.Factor != 2 || r.Scaled.Items[0].Quantity != 600 || r.Scaled.Items[1].Quantity != 2 {
		t.Fatalf("scaled %+v", r.Scaled)
	}
	if r.Scaled.Totals[0].Amount != 1217 { // 608.38 × 2 = 1216.76
		t.Fatalf("scaled energy %v", r.Scaled.Totals[0].Amount)
	}
}

func TestRecipeWithoutCookedWeightWarns(t *testing.T) {
	r, err := CalculateRecipe(DefaultNutrients, RecipeInput{Servings: 1, Items: []Item{{FoodID: rice().ID, Quantity: 200, Unit: "g"}}}, catalogue(rice()))
	if err != nil {
		t.Fatal(err)
	}
	if r.Per100gBase != "raw_ingredient_weight" || !hasWarning(r.Warnings, "RAW_WEIGHT_BASIS") {
		t.Fatalf("%+v", r)
	}
	if _, err := CalculateRecipe(DefaultNutrients, RecipeInput{Servings: 0, Items: []Item{{FoodID: rice().ID, Quantity: 1}}}, catalogue(rice())); err == nil {
		t.Fatal("zero servings accepted")
	}
}
