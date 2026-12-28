package foods

import (
	"slices"
	"strings"
	"testing"

	"github.com/nutriq/backend/internal/nutrition"
)

// Data-quality checks on the curated seed catalogue. The same rules apply to admin edits and imports through
// Validate; these tests catch problems that need knowledge across records.

func seedInputs(t *testing.T) ([]FoodInput, map[string][]*string) {
	t.Helper()
	inputs, links, err := SeedInputs()
	if err != nil {
		t.Fatal(err)
	}
	return inputs, links
}

func TestQualityNoDuplicateFoods(t *testing.T) {
	inputs, _ := seedInputs(t)
	seen := map[string]string{}
	for _, in := range inputs {
		key := strings.Join([]string{strings.ToLower(in.Name), in.Category, deref(in.PreparationMethod), deref(in.Region)}, "|")
		if other, ok := seen[key]; ok {
			t.Errorf("%s and %s have the same name, category, preparation method and region", other, in.Slug)
		}
		seen[key] = in.Slug
	}
}

func TestQualityEveryValueHasASource(t *testing.T) {
	inputs, _ := seedInputs(t)
	for _, in := range inputs {
		for _, n := range in.Nutrients {
			if n.Source == "" {
				t.Errorf("%s/%s: nutrient value without a data source", in.Slug, n.Code)
			}
		}
		for _, s := range in.Servings {
			if s.Source == "" {
				t.Errorf("%s/%s: serving without a data source", in.Slug, s.Label)
			}
		}
	}
}

func TestQualityServingsAndUnits(t *testing.T) {
	inputs, _ := seedInputs(t)
	units := nutrition.ServingUnits()
	for _, in := range inputs {
		for _, s := range in.Servings {
			if !slices.Contains(units, s.Unit) {
				t.Errorf("%s/%s: unknown unit %q", in.Slug, s.Label, s.Unit)
			}
			if s.Grams <= 0 || s.Grams > 5000 {
				t.Errorf("%s/%s: implausible serving weight %.0f g", in.Slug, s.Label, s.Grams)
			}
			if s.Quantity <= 0 {
				t.Errorf("%s/%s: quantity must be positive", in.Slug, s.Label)
			}
		}
		for _, n := range in.Nutrients {
			if n.PerUnit != "g" && n.PerUnit != "ml" {
				t.Errorf("%s/%s: reference unit %q", in.Slug, n.Code, n.PerUnit)
			}
			if n.Amount < 0 {
				t.Errorf("%s/%s: negative amount", in.Slug, n.Code)
			}
		}
	}
}

func TestQualityIngredientReferences(t *testing.T) {
	inputs, links := seedInputs(t)
	bySlug := map[string]FoodInput{}
	for _, in := range inputs {
		bySlug[in.Slug] = in
	}
	for slug, ls := range links {
		for _, l := range ls {
			if l == nil {
				continue
			}
			ing, ok := bySlug[*l]
			if !ok {
				t.Errorf("%s links unknown ingredient food %s", slug, *l)
				continue
			}
			if *l == slug {
				t.Errorf("%s lists itself as an ingredient", slug)
			}
			// A linked ingredient must not itself be a recipe that links back (no cycles of length 2).
			for _, back := range links[*l] {
				if back != nil && *back == slug {
					t.Errorf("%s and %s list each other as ingredients", slug, ing.Slug)
				}
			}
		}
	}
}

// allergenWords are ingredient words that imply an allergen. A food whose ingredients mention one must record
// that allergen (contains or may_contain); missing allergen information is never left to look safe.
var allergenWords = map[string][]string{
	"shellfish":    {"crayfish", "shrimp", "prawn", "crab", "lobster", "periwinkle"},
	"fish":         {"fish", "stockfish", "tilapia", "catfish", "mackerel", "sardine", "salmon", "herring", "tuna", "cod", "anchovy"},
	"milk":         {"milk", "cheese", "butter", "cream", "yoghurt", "yogurt", "whey", "ghee", "custard"},
	"egg":          {"egg"},
	"peanut":       {"groundnut", "peanut"},
	"wheat_gluten": {"wheat", "flour", "bread", "semolina", "couscous", "pasta", "spaghetti", "noodle"},
	"soy":          {"soy", "soya", "soybean"},
	"sesame":       {"sesame", "beniseed"},
}

// allergenExceptions are words that look like an allergen word but are not that allergen.
var allergenExceptions = map[string][]string{
	"milk":         {"coconut milk", "tiger nut milk"},
	"wheat_gluten": {"plantain flour", "yam flour", "cassava flour", "rice flour", "corn flour", "maize flour", "bread fruit", "breadfruit"},
	"fish":         {"fish sauce"},
	"peanut":       {},
}

func TestQualityIngredientAllergensAreRecorded(t *testing.T) {
	inputs, _ := seedInputs(t)
	for _, in := range inputs {
		if in.AllergenStatus == "incomplete" {
			continue // already flagged as unknown; eligibility treats it as insufficient data
		}
		recorded := map[string]bool{}
		for _, a := range in.Allergens {
			recorded[a.Allergen] = true
		}
		for _, ing := range in.Ingredients {
			text := ingredientText(FoodInput{Ingredients: []IngredientInput{ing}})
			for allergen, words := range allergenWords {
				if recorded[allergen] {
					continue
				}
				w := mentions(text, words)
				if w == "" {
					continue
				}
				excused := false
				for _, ex := range allergenExceptions[allergen] {
					if strings.Contains(" "+text+" ", " "+ex+" ") {
						excused = true
					}
				}
				if !excused {
					t.Errorf("%s: ingredient %q mentions %q but %s is not recorded as an allergen", in.Slug, ing.Name, w, allergen)
				}
			}
		}
	}
}

func TestQualityCategoryTree(t *testing.T) {
	l := staticLookups()
	for child, parent := range SeedCategoryParents {
		if !l.Categories[parent] {
			t.Errorf("category %s has unknown parent %s", child, parent)
		}
		if RootOf(child) == child {
			t.Errorf("category %s: parent chain does not reach a top-level category", child)
		}
	}
	inputs, _ := seedInputs(t)
	for _, in := range inputs {
		if !l.Categories[in.Category] {
			t.Errorf("%s: unknown category %s", in.Slug, in.Category)
		}
	}
}

func TestQualityRawAndCookedAreSeparateRecords(t *testing.T) {
	inputs, _ := seedInputs(t)
	for _, in := range inputs {
		if in.PreparationMethod == nil {
			continue
		}
		name := strings.ToLower(in.Name)
		if *in.PreparationMethod == "raw" && (strings.Contains(name, "boiled") || strings.Contains(name, "fried") || strings.Contains(name, "cooked")) {
			t.Errorf("%s: a cooked name with preparation method raw", in.Slug)
		}
	}
}
