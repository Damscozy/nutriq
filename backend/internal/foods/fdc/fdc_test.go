package fdc

import (
	"strings"
	"testing"

	"github.com/nutriq/backend/internal/nutrition"
)

// A trimmed SR Legacy document in the official layout (values for NDB 20045 as published).
const sample = `{"SRLegacyFoods":[{"fdcId":168878,"ndbNumber":20045,"description":"Rice, white, long-grain, regular, enriched, cooked",
"publicationDate":"4/1/2019","foodCategory":{"description":"Cereal Grains and Pasta"},
"foodNutrients":[{"nutrient":{"id":1008,"unitName":"kcal"},"amount":130.0},{"nutrient":{"id":1003,"unitName":"g"},"amount":2.69},
{"nutrient":{"id":1005,"unitName":"g"},"amount":28.17},{"nutrient":{"id":1004,"unitName":"g"},"amount":0.28},
{"nutrient":{"id":1089,"unitName":"mg"},"amount":1.2},{"nutrient":{"id":1110,"unitName":"IU"},"amount":0.0},
{"nutrient":{"id":1106,"unitName":"µg"},"amount":0.0}],
"foodPortions":[{"amount":1.0,"modifier":"cup","gramWeight":158.0,"sequenceNumber":1}]},
{"fdcId":1,"ndbNumber":99999,"description":"Other","foodNutrients":[],"foodPortions":[]}]}`

func TestExtractMapsNutrientsAndPortions(t *testing.T) {
	got, err := Extract(strings.NewReader(sample), nutrition.DefaultNutrients, []int{20045})
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 {
		t.Fatalf("%d foods", len(got))
	}
	f := got[0]
	if f.FDCID != 168878 || f.Nutrients["energy_kcal"] != 130 || f.Nutrients["protein"] != 2.69 || f.Nutrients["iron"] != 1.2 {
		t.Fatalf("%+v", f)
	}
	if _, ok := f.Nutrients["vitamin_d"]; ok {
		t.Fatal("IU vitamin D (1110) must not be mapped; NutriQ tracks µg (1114)")
	}
	if v, ok := f.Nutrients["vitamin_a"]; !ok || v != 0 {
		t.Fatal("a published zero is data and must be kept")
	}
	if len(f.Portions) != 1 || f.Portions[0].GramWeight != 158 {
		t.Fatalf("portions %+v", f.Portions)
	}
}

func TestExtractFailsOnMissingRecord(t *testing.T) {
	if _, err := Extract(strings.NewReader(sample), nutrition.DefaultNutrients, []int{20045, 12345}); err == nil {
		t.Fatal("missing NDB must fail")
	}
}

func TestExtractRejectsUnitMismatch(t *testing.T) {
	bad := strings.Replace(sample, `"id":1089,"unitName":"mg"`, `"id":1089,"unitName":"g"`, 1)
	if _, err := Extract(strings.NewReader(bad), nutrition.DefaultNutrients, []int{20045}); err == nil {
		t.Fatal("unit mismatch must fail")
	}
}

func TestPortionUnit(t *testing.T) {
	cases := map[string]string{"cup": "cup", "cup, chopped": "cup", "cup slices": "cup", "cup (8 fl oz)": "cup", "tbsp": "tbsp", "fl oz": "fl_oz",
		"slice, thin": "slice", "fillet": "fillet", "medium (7\" to 7-7/8\" long)": "piece", "large": "piece", "NLEA serving": "serving",
		"container (6 oz)": "serving", "wedge (approx 1/16 of melon)": "wedge"}
	for mod, want := range cases {
		got, ok := PortionUnit(Portion{Amount: 1, Modifier: mod})
		if !ok || got != want {
			t.Errorf("%q → %q %v, want %q", mod, got, ok, want)
		}
	}
	for _, mod := range []string{"oz", "quart"} {
		if _, ok := PortionUnit(Portion{Amount: 1, Modifier: mod}); ok {
			t.Errorf("%q should be skipped", mod)
		}
	}
	if PortionLabel(Portion{Amount: 0.5, Modifier: "cup, cubes"}) != "0.5 cup, cubes" {
		t.Error("label")
	}
}
