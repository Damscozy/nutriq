package foods

import (
	"testing"
)

func TestCSVAdapterReadsNutrientsAndKeepsBlanksMissing(t *testing.T) {
	csv := "slug,name,category,food_type,allergens,may_contain,source,basis,energy_kcal,protein,carbohydrate,fat,sodium,serving_label,serving_quantity,serving_unit,serving_grams\n" +
		"test-bread,Test bread,breakfast,Prepared meal,gluten;Eggs,sesame,test-source,label,265,9,49,3.2,,1 slice,1,Slices,30\n" +
		"bad-row,Bad,breakfast,ingredient,,,test-source,label,abc,,,,,,,,\n"
	recs, err := CSVAdapter{}.Parse([]byte(csv))
	if err != nil {
		t.Fatal(err)
	}
	if len(recs) != 2 {
		t.Fatalf("got %d records", len(recs))
	}
	in := recs[0].Input
	if recs[0].Problems != nil {
		t.Fatalf("unexpected problems %v", recs[0].Problems)
	}
	NormaliseImport(&in)
	if in.FoodType != "prepared_food" {
		t.Errorf("food type %q", in.FoodType)
	}
	if len(in.Nutrients) != 4 {
		t.Errorf("blank sodium must stay missing, got %d nutrients", len(in.Nutrients))
	}
	for _, n := range in.Nutrients {
		if n.Code == "sodium" {
			t.Errorf("blank sodium imported as %v", n.Amount)
		}
		if n.VerificationStatus != "unverified" {
			t.Errorf("imported %s should be unverified, got %q", n.Code, n.VerificationStatus)
		}
	}
	got := map[string]string{}
	for _, a := range in.Allergens {
		got[a.Allergen] = a.Presence
	}
	if got["wheat_gluten"] != "contains" || got["egg"] != "contains" || got["sesame"] != "may_contain" {
		t.Errorf("allergen mapping %v", got)
	}
	if in.Servings[0].Unit != "slice" {
		t.Errorf("unit alias: %q", in.Servings[0].Unit)
	}
	if recs[1].Problems["energy_kcal"] == "" {
		t.Errorf("bad number not reported: %v", recs[1].Problems)
	}
}

func TestCSVAdapterRejectsMissingColumns(t *testing.T) {
	if _, err := (CSVAdapter{}).Parse([]byte("slug,name\nx,y\n")); err == nil {
		t.Fatal("expected missing category column error")
	}
}

func TestJSONAdapterAcceptsArrayAndWrapper(t *testing.T) {
	for _, doc := range []string{`[{"slug":"a","name":"A","category":"snacks"}]`, `{"foods":[{"slug":"a","name":"A","category":"snacks"}]}`} {
		recs, err := JSONAdapter{}.Parse([]byte(doc))
		if err != nil || len(recs) != 1 || recs[0].Input.Slug != "a" {
			t.Fatalf("%s: %v %+v", doc, err, recs)
		}
	}
	recs, err := JSONAdapter{}.Parse([]byte(`[{"slug":"a","nmae":"typo"}]`))
	if err != nil || recs[0].Problems == nil {
		t.Fatalf("unknown field must be reported: %v %+v", err, recs)
	}
}

func TestImportDefaultsAllergenStatusToIncomplete(t *testing.T) {
	in := FoodInput{Slug: "x", Name: "X", Category: "Snacks"}
	NormaliseImport(&in)
	if in.AllergenStatus != "incomplete" || in.Category != "snacks" {
		t.Fatalf("%+v", in)
	}
}
