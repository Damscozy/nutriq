package foods

import (
	"encoding/json"
	"testing"

	"github.com/nutriq/backend/internal/foods/seeddata"
)

// Guards ADR-004 provenance rules on the seed catalogue.
func TestSeedCatalogueProvenance(t *testing.T) {
	var items []seedFood
	if err := json.Unmarshal(seeddata.FoodsJSON, &items); err != nil {
		t.Fatal(err)
	}
	slugs := map[string]bool{}
	required := []string{"jollof-rice", "white-rice-boiled", "ofada-rice", "beans-boiled", "moi-moi", "akara", "yam-boiled",
		"plantain-boiled", "sweet-potato-boiled", "egusi-soup", "efo-riro", "okra-soup", "chicken-breast-grilled", "tilapia-grilled", "egg-boiled"}
	for _, it := range items {
		if slugs[it.Slug] {
			t.Errorf("duplicate slug %s", it.Slug)
		}
		slugs[it.Slug] = true
		if it.SourceName == "" {
			t.Errorf("%s: missing source", it.Slug)
		}
		if it.VerificationStatus == "verified" {
			t.Errorf("%s: seed values are transcribed and must not claim 'verified'", it.Slug)
		}
		if _, err := DietTagsFor(it.Animal); err != nil {
			t.Error(err)
		}
		if it.ServingSizeG <= 0 || it.Kcal < 0 {
			t.Errorf("%s: bad serving/energy", it.Slug)
		}
		// Energy from macros should be within a loose band of the stated kcal
		// (Atwater 4/4/9 with fibre counted at 2 kcal/g, since USDA carbs include fibre).
		fiber := 0.0
		if it.Fiber != nil {
			fiber = *it.Fiber
		}
		atwater := it.Protein*4 + (it.Carbs-fiber)*4 + fiber*2 + it.Fat*9
		if it.Kcal > 20 && (atwater < it.Kcal*0.8 || atwater > it.Kcal*1.2) {
			t.Errorf("%s: kcal %.0f inconsistent with macros (%.0f)", it.Slug, it.Kcal, atwater)
		}
	}
	for _, s := range required {
		if !slugs[s] {
			t.Errorf("missing required Nigerian food %s", s)
		}
	}
}
