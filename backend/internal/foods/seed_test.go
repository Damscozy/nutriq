package foods

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods/seeddata"
	"github.com/nutriq/backend/internal/nutrition"
)

// staticLookups mirrors the reference rows seeded by migration 00003 (the integration test checks the database
// copy against nutrition.DefaultNutrients).
func staticLookups() Lookups {
	l := Lookups{Categories: map[string]bool{}, Methods: map[string]bool{}, Nutrients: map[string]nutrition.NutrientDef{}, Sources: map[string]db.FoodDataSource{}}
	for _, c := range []string{"rice_grains", "tubers", "swallows", "legumes", "fruits", "vegetables", "meat_poultry", "eggs", "fish_seafood", "dairy",
		"nuts_seeds", "oils_fats", "snacks", "beverages", "soups_stews", "prepared_meals", "breakfast", "desserts"} {
		l.Categories[c] = true
	}
	for c := range SeedCategoryParents {
		l.Categories[c] = true
	}
	for _, m := range []string{"raw", "boiled", "steamed", "fried", "deep_fried", "grilled", "roasted", "baked", "stewed", "fermented", "pounded",
		"reconstituted", "brewed", "dried", "canned", "smoked"} {
		l.Methods[m] = true
	}
	for _, d := range nutrition.DefaultNutrients {
		l.Nutrients[d.Code] = d
	}
	l.Sources[SourceFDC] = db.FoodDataSource{Slug: SourceFDC}
	l.Sources[SourceEstimate] = db.FoodDataSource{Slug: SourceEstimate}
	l.Sources[SourceCalculation] = db.FoodDataSource{Slug: SourceCalculation}
	return l
}

func TestSeedCatalogueIsValidAndSourced(t *testing.T) {
	inputs, links, err := SeedInputs()
	if err != nil {
		t.Fatal(err)
	}
	l := staticLookups()
	slugs := map[string]bool{}
	perCategory := map[string]int{}
	for _, in := range inputs {
		if slugs[in.Slug] {
			t.Errorf("duplicate slug %s", in.Slug)
		}
		slugs[in.Slug] = true
		perCategory[in.Category]++
		if root := RootOf(in.Category); root != in.Category {
			perCategory[root]++
		}
		if err := in.Validate(l); err != nil {
			t.Errorf("%s: %v %v", in.Slug, err, detailsOf(err))
		}
		for _, n := range in.Nutrients {
			if n.Source == "" || n.SourceReference == nil || *n.SourceReference == "" {
				t.Errorf("%s/%s: every value needs a source and reference", in.Slug, n.Code)
			}
			if n.Basis == "estimated" && n.VerificationStatus == "verified" {
				t.Errorf("%s/%s: estimate marked verified", in.Slug, n.Code)
			}
			if n.VerificationStatus == "verified" && n.Source != SourceFDC {
				t.Errorf("%s/%s: only machine-imported FDC values may be verified", in.Slug, n.Code)
			}
		}
		defaults := 0
		for _, s := range in.Servings {
			if s.IsDefault {
				defaults++
			}
		}
		if len(in.Servings) > 0 && defaults != 1 {
			t.Errorf("%s: %d default servings", in.Slug, defaults)
		}
		// Energy must agree loosely with Atwater factors (USDA carbohydrate includes fibre, counted at 2 kcal/g).
		v := map[string]float64{}
		for _, n := range in.Nutrients {
			v[n.Code] = n.Amount
		}
		if e, ok := v["energy_kcal"]; ok && e > 50 { // below that, rounding and food-specific factors dominate
			atwater := v["protein"]*4 + (v["carbohydrate"]-v["fibre"])*4 + v["fibre"]*2 + v["fat"]*9
			if atwater < e*0.8 || atwater > e*1.2 {
				t.Errorf("%s: %.0f kcal inconsistent with macros (%.0f)", in.Slug, e, atwater)
			}
		}
	}
	for slug, ls := range links {
		for _, s := range ls {
			if s != nil && *s == slug {
				t.Errorf("%s: lists itself as an ingredient", slug)
			}
			if s != nil && !slugs[*s] {
				t.Errorf("%s: ingredient links unknown food %s", slug, *s)
			}
		}
	}
	for c := range l.Categories {
		if perCategory[c] == 0 {
			t.Errorf("category %s has no foods", c)
		}
	}
}

func TestNigerianFoodsArePresent(t *testing.T) {
	inputs, _, err := SeedInputs()
	if err != nil {
		t.Fatal(err)
	}
	have := map[string]FoodInput{}
	for _, in := range inputs {
		have[in.Slug] = in
	}
	// The Phase 3 brief's list, by slug.
	required := []string{"jollof-rice", "ofada-rice", "white-rice-boiled", "nigerian-fried-rice", "moi-moi", "akara", "eba", "amala",
		"pounded-yam", "fufu", "egusi-soup", "efo-riro", "ogbono-soup", "okra-soup", "beans-porridge", "yam-porridge", "yam-boiled",
		"dodo-fried-plantain", "plantain-roasted", "beef-suya", "tilapia-grilled", "fish-pepper-soup", "chicken-stew"}
	for _, s := range required {
		if _, ok := have[s]; !ok {
			t.Errorf("missing Nigerian food %s", s)
		}
	}
	// Foods without published composition data are listed honestly, with no numbers.
	for _, s := range []string{"fufu", "ogbono-soup"} {
		if len(have[s].Nutrients) != 0 {
			t.Errorf("%s should carry no invented values", s)
		}
	}
}

func TestFDCExtractCoversSeed(t *testing.T) {
	var doc fdcDoc
	if err := json.Unmarshal(seeddata.FDCJSON, &doc); err != nil {
		t.Fatal(err)
	}
	ndbs, err := SeedNDBNumbers()
	if err != nil {
		t.Fatal(err)
	}
	got := map[int]bool{}
	for _, f := range doc.Foods {
		got[f.NDB] = true
		for _, c := range []string{"energy_kcal", "protein", "carbohydrate", "fat"} {
			if _, ok := f.Nutrients[c]; !ok {
				t.Errorf("NDB %d lacks %s", f.NDB, c)
			}
		}
	}
	for _, n := range ndbs {
		if !got[n] {
			t.Errorf("NDB %d referenced by the seed but not extracted", n)
		}
	}
	if len(doc.Foods) != len(ndbs) {
		t.Errorf("extract has %d foods, seed references %d (regenerate with cmd/fdc-extract)", len(doc.Foods), len(ndbs))
	}
}

func TestSeedSummariesSkipFoodsWithoutNutrition(t *testing.T) {
	fs, err := SeedSummaries()
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range fs {
		if f.Slug == "fufu" || f.Slug == "ogbono-soup" {
			t.Errorf("%s has no nutrition and must not be offered to planning", f.Slug)
		}
		if f.Kcal100g <= 0 && f.Slug != "water" && f.Slug != "black-tea" && f.Slug != "coffee-brewed" {
			t.Errorf("%s: zero energy", f.Slug)
		}
	}
}

// A serving's unit must match what its label describes: "1 plate" stored as 1 cup would make "1 cup" of that food
// weigh a plate. Volume and count records must start with their unit word, after the number and an optional size.
func TestSeedServingLabelsMatchUnits(t *testing.T) {
	inputs, _, err := SeedInputs()
	if err != nil {
		t.Fatal(err)
	}
	words := map[string][]string{
		"cup": {"cup"}, "tbsp": {"tbsp", "tablespoon"}, "tsp": {"tsp", "teaspoon"}, "fl_oz": {"fl oz"},
		"slice": {"slice"}, "plate": {"plate"}, "bowl": {"bowl"}, "wrap": {"wrap"}, "ball": {"ball"},
		"handful": {"handful"}, "fillet": {"fillet"}, "tin": {"tin"}, "wedge": {"wedge"}, "stick": {"stick"},
	}
	for _, in := range inputs {
		for _, s := range in.Servings {
			ws, ok := words[s.Unit]
			if !ok {
				continue
			}
			label := strings.TrimLeft(strings.ToLower(s.Label), "0123456789./½¼¾ ")
			for _, size := range []string{"small ", "medium ", "large ", "serving "} {
				label = strings.TrimPrefix(label, size)
			}
			found := false
			for _, w := range ws {
				if strings.HasPrefix(label, w) {
					found = true
				}
			}
			if !found {
				t.Errorf("%s: serving %q is stored in %s", in.Slug, s.Label, s.Unit)
			}
		}
	}
}
