package app_test

import (
	"context"
	"strings"
	"testing"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods"
)

func (h *harness) admin(email string) session {
	s := h.verifiedUser(email)
	h.execFn(`UPDATE users SET role = 'nutrition_data_manager' WHERE id = $1`, s.userID)
	return s
}

func TestSearchHandlesHyphensAndVariants(t *testing.T) {
	h := newHarness(t)
	s := h.signup("hyphen@example.com")
	for q, want := range map[string]string{"efo-riro": "Efo riro", "efo riro": "Efo riro", "Nigerian jollof": "Jollof rice", "moin moin": "Moi moi",
		"moin-moin": "Moi moi", "jolof": "Jollof rice"} {
		got := names(h.do("GET", "/api/v1/foods/search?q="+strings.ReplaceAll(q, " ", "+"), s.access, nil))
		found := false
		for _, n := range got {
			found = found || strings.HasPrefix(n, want)
		}
		if !found {
			t.Errorf("%q: %s missing from %v", q, want, got)
		}
	}
}

func TestCatalogueFiltersAndNewestSort(t *testing.T) {
	h := newHarness(t)
	s := h.signup("filters2@example.com")
	for _, it := range h.do("GET", "/api/v1/foods?preparation_method=grilled&limit=50", s.access, nil).data()["items"].([]any) {
		if m := it.(map[string]any); m["preparation_method"] != "grilled" {
			t.Fatalf("preparation filter leak: %v", m["name"])
		}
	}
	for _, it := range h.do("GET", "/api/v1/foods?min_protein=20&max_kcal=250&limit=50", s.access, nil).data()["items"].([]any) {
		p := it.(map[string]any)["per_100g"].(map[string]any)
		if p["protein_g"].(float64) < 20 || p["calories"].(float64) > 250 {
			t.Fatalf("nutrition filter leak: %v", it.(map[string]any)["name"])
		}
	}
	vegan := names(h.do("GET", "/api/v1/foods?attribute=vegan&category=soups_stews&limit=50", s.access, nil))
	for _, n := range vegan {
		if strings.Contains(n, "Egusi") {
			t.Fatalf("egusi soup is not vegan: %v", vegan)
		}
	}
	if r := h.do("GET", "/api/v1/foods?attribute=keto", s.access, nil); r.Status != 422 {
		t.Fatalf("unknown attribute %d", r.Status)
	}
	if r := h.do("GET", "/api/v1/foods?sort=newest&limit=3", s.access, nil); r.Status != 200 {
		t.Fatalf("newest %d", r.Status)
	}
	// Category detail has its path and subcategories; the list filter includes descendants.
	c := h.do("GET", "/api/v1/foods/categories/fish_seafood", s.access, nil).data()
	if len(c["subcategories"].([]any)) != 5 {
		t.Fatalf("fish subcategories %v", c["subcategories"])
	}
	smoked := h.do("GET", "/api/v1/foods/categories/smoked_fish", s.access, nil).data()
	if p := smoked["path"].([]any); len(p) != 2 || p[0].(map[string]any)["slug"] != "fish_seafood" {
		t.Fatalf("path %v", p)
	}
	if n := names(h.do("GET", "/api/v1/foods?category=fish_seafood&limit=50", s.access, nil)); !strings.Contains(strings.Join(n, ","), "Smoked herring") {
		t.Fatalf("fish category should include smoked herring: %v", n)
	}
}

func TestFavouritesAreTheUsersOwn(t *testing.T) {
	h := newHarness(t)
	a := h.signup("fav-a@example.com")
	b := h.signup("fav-b@example.com")
	rice := foodIDBySlug(h, "jollof-rice")
	if r := h.do("POST", "/api/v1/users/me/favourites/foods/"+rice, a.access, nil); r.Status != 200 {
		t.Fatalf("add %d %v", r.Status, r.Body)
	}
	h.do("POST", "/api/v1/users/me/favourites/foods/"+rice, a.access, nil) // idempotent
	list := h.do("GET", "/api/v1/users/me/favourites/foods", a.access, nil).data()
	if list["total"].(float64) != 1 || list["items"].([]any)[0].(map[string]any)["is_favourite"] != true {
		t.Fatalf("favourites %v", list)
	}
	if other := h.do("GET", "/api/v1/users/me/favourites/foods", b.access, nil).data(); other["total"].(float64) != 0 {
		t.Fatalf("another user's favourites leaked: %v", other)
	}
	// B removing the same food does not touch A's favourite.
	h.do("DELETE", "/api/v1/users/me/favourites/foods/"+rice, b.access, nil)
	if d := h.do("GET", "/api/v1/foods/"+rice, a.access, nil).data(); d["is_favourite"] != true {
		t.Fatalf("detail favourite flag %v", d["is_favourite"])
	}
	// Preferences still expose favourites (read from the table).
	if p := h.do("GET", "/api/v1/preferences", a.access, nil).data(); len(p["favourite_food_ids"].([]any)) != 1 {
		t.Fatalf("preferences favourites %v", p)
	}
	if r := h.do("DELETE", "/api/v1/users/me/favourites/foods/"+rice, a.access, nil); r.Status != 204 {
		t.Fatalf("remove %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/users/me/favourites/foods/00000000-0000-0000-0000-000000000000", a.access, nil); r.Status != 404 {
		t.Fatalf("unknown food %d", r.Status)
	}
}

func TestEligibilityUsesProfileAllergies(t *testing.T) {
	h := newHarness(t)
	s := h.signup("elig@example.com")
	groundnutSoup := foodIDBySlug(h, "beef-suya")
	rice := foodIDBySlug(h, "white-rice-boiled")
	// Allergies not answered yet: never "eligible".
	e := h.do("GET", "/api/v1/foods/"+rice+"/eligibility", s.access, nil).data()
	if e["status"] != "insufficient_data" {
		t.Fatalf("unknown allergy status: %v", e)
	}
	if r := h.do("PATCH", "/api/v1/profile/allergies", s.access, map[string]any{"allergy_status": "has_allergies",
		"allergies": []map[string]any{{"allergen": "peanut", "severity": "mild"}}}); r.Status != 200 {
		t.Fatalf("set allergies %d %v", r.Status, r.Body)
	}
	if e := h.do("GET", "/api/v1/foods/"+groundnutSoup+"/eligibility", s.access, nil).data(); e["status"] != "excluded" {
		t.Fatalf("groundnut soup for peanut allergy: %v", e)
	}
	if e := h.do("GET", "/api/v1/foods/"+rice+"/eligibility", s.access, nil).data(); e["status"] != "eligible" {
		t.Fatalf("rice for peanut allergy: %v", e)
	}
	// Incomplete allergen data is never treated as safe.
	h.execFn(`UPDATE foods SET allergen_status = 'incomplete' WHERE id = $1`, rice)
	if e := h.do("GET", "/api/v1/foods/"+rice+"/eligibility", s.access, nil).data(); e["status"] != "insufficient_data" {
		t.Fatalf("incomplete allergen data: %v", e)
	}
	batch := h.do("POST", "/api/v1/foods/eligibility", s.access, map[string]any{"food_ids": []string{rice, groundnutSoup, "00000000-0000-0000-0000-000000000000"}}).data()
	if len(batch["items"].([]any)) != 2 || len(batch["not_found"].([]any)) != 1 {
		t.Fatalf("batch %v", batch)
	}
	// for_me annotates list items; the detail always carries the caller's result.
	items := h.do("GET", "/api/v1/foods?q=suya&for_me=true", s.access, nil).data()["items"].([]any)
	if len(items) == 0 || items[0].(map[string]any)["eligibility"] == nil {
		t.Fatalf("for_me items %v", items)
	}
	if d := h.do("GET", "/api/v1/foods/"+groundnutSoup, s.access, nil).data(); d["eligibility"].(map[string]any)["status"] != "excluded" {
		t.Fatalf("detail eligibility %v", d["eligibility"])
	}
}

func TestAdminCategoriesAndPartialEdits(t *testing.T) {
	h := newHarness(t)
	s := h.admin("cat-admin@example.com")
	if r := h.do("POST", "/api/v1/admin/food-categories", s.access, map[string]any{"slug": "street_food", "name": "Street food", "parent": "prepared_meals"}); r.Status != 201 {
		t.Fatalf("create category %d %v", r.Status, r.Body)
	}
	// Moving a category under its own descendant is refused.
	if r := h.do("PATCH", "/api/v1/admin/food-categories/prepared_meals", s.access, map[string]any{"parent": "street_food"}); r.Status != 422 {
		t.Fatalf("cycle %d", r.Status)
	}
	// Deactivating a category with active foods is refused.
	if r := h.do("PATCH", "/api/v1/admin/food-categories/fish_seafood", s.access, map[string]any{"is_active": false}); r.Status != 422 {
		t.Fatalf("deactivate with foods %d", r.Status)
	}
	// Moving a food into the new category updates its top-level category.
	suya := foodIDBySlug(h, "beef-suya")
	p := h.do("PATCH", "/api/v1/admin/foods/"+suya, s.access, map[string]any{"category": "street_food"})
	if p.Status != 200 || p.data()["root_category"] != "prepared_meals" {
		t.Fatalf("patch category %d %v", p.Status, p.data()["root_category"])
	}
	// Nutrient endpoints: add sodium, change it, delete it.
	r := h.do("POST", "/api/v1/admin/foods/"+suya+"/nutrients", s.access, map[string]any{"code": "sodium", "amount": 480, "basis": "estimated",
		"verification_status": "estimated", "source": "nutriq-recipe-estimate"})
	if r.Status != 200 {
		t.Fatalf("add nutrient %d %v", r.Status, r.Body)
	}
	if r := h.do("PATCH", "/api/v1/admin/foods/"+suya+"/nutrients/sodium", s.access, map[string]any{"amount": 500}); r.Status != 200 {
		t.Fatalf("patch nutrient %d %v", r.Status, r.Body)
	}
	if r := h.do("DELETE", "/api/v1/admin/foods/"+suya+"/nutrients/sodium", s.access, nil); r.Status != 200 {
		t.Fatalf("delete nutrient %d %v", r.Status, r.Body)
	}
	if r := h.do("POST", "/api/v1/admin/foods/"+suya+"/servings", s.access, map[string]any{"label": "1 stick", "quantity": 1, "unit": "piece",
		"grams": 40, "basis": "estimated", "verification_status": "estimated", "source": "nutriq-recipe-estimate"}); r.Status != 201 {
		t.Fatalf("add serving %d %v", r.Status, r.Body)
	}
	q := h.do("GET", "/api/v1/admin/catalogue/quality", s.access, nil)
	if q.Status != 200 || q.data()["active"].(float64) < 100 {
		t.Fatalf("quality %d %v", q.Status, q.Body)
	}
}

func TestFoodImportPipeline(t *testing.T) {
	h := newHarness(t)
	s := h.admin("import-admin@example.com")
	csv := "slug,name,category,food_type,preparation_method,allergens,source,basis,energy_kcal,protein,carbohydrate,fat,sodium\n" +
		"kilishi,Kilishi,meat_poultry,prepared_food,dried,peanut,nutriq-recipe-estimate,estimated,410,55,15,14,\n" +
		"kilishi,Kilishi again,meat_poultry,prepared_food,dried,,nutriq-recipe-estimate,estimated,400,50,15,14,\n" +
		"jollof-rice,Jollof rice,jollof_rice,prepared_food,,,nutriq-recipe-estimate,estimated,150,3,25,4,\n" +
		"bad-food,Bad food,nonsense,ingredient,,,nutriq-recipe-estimate,estimated,100,1,1,1,\n" +
		"bad-number,Bad number,snacks,ingredient,,,nutriq-recipe-estimate,estimated,lots,1,1,1,\n"
	r := h.do("POST", "/api/v1/admin/foods/import", s.access, map[string]any{"format": "csv", "mode": "upsert", "filename": "batch.csv", "content": csv})
	if r.Status != 202 || r.data()["status"] != "queued" {
		t.Fatalf("queue %d %v", r.Status, r.Body)
	}
	jobID := r.data()["id"].(string)
	ctx := context.Background()
	im := foods.Importer{Q: db.New(h.pool), Tx: database.PoolTx{Pool: h.pool}}
	if ran, err := im.RunNext(ctx); err != nil || !ran {
		t.Fatalf("run %v %v", ran, err)
	}
	job := h.do("GET", "/api/v1/admin/food-imports/"+jobID, s.access, nil).data()
	if job["status"] != "completed" || job["total"].(float64) != 5 || job["created"].(float64) != 1 || job["skipped"].(float64) != 1 || job["failed"].(float64) != 3 {
		t.Fatalf("report %v", job)
	}
	byRecord := map[float64]string{}
	for _, e := range job["errors"].([]any) {
		m := e.(map[string]any)
		byRecord[m["record"].(float64)] += m["outcome"].(string) + ":" + m["message"].(string) + ";"
	}
	if !strings.Contains(byRecord[2], "duplicates record 1") || !strings.Contains(byRecord[3], "curated") ||
		!strings.Contains(byRecord[4], "category") || !strings.Contains(byRecord[5], "number") {
		t.Fatalf("errors %v", byRecord)
	}
	// The imported food: estimated values stay estimated, blank sodium stays missing, allergens recorded.
	d := h.do("GET", "/api/v1/foods/"+foodIDBySlug(h, "kilishi"), s.access, nil).data()
	if d["verification"].(map[string]any)["status"] != "estimated" || d["allergen_status"] != "incomplete" {
		t.Fatalf("imported %v %v", d["verification"], d["allergen_status"])
	}
	for _, n := range d["nutrients"].([]any) {
		if n.(map[string]any)["code"] == "sodium" {
			t.Fatal("blank sodium was stored")
		}
	}
	// Re-importing in upsert mode updates the import's own record; create_only skips it.
	r = h.do("POST", "/api/v1/admin/foods/import", s.access, map[string]any{"format": "json", "mode": "upsert",
		"content": `[{"slug":"kilishi","name":"Kilishi","category":"meat_poultry","food_type":"prepared_food","preparation_method":"dried",
		"allergens":[{"allergen":"peanut","presence":"contains"}],"nutrients":[{"code":"energy_kcal","amount":405,"basis":"estimated","source":"nutriq-recipe-estimate"}]}]`})
	if r.Status != 202 {
		t.Fatalf("queue json %d %v", r.Status, r.Body)
	}
	if _, err := im.RunNext(ctx); err != nil {
		t.Fatal(err)
	}
	if job := h.do("GET", "/api/v1/admin/food-imports/"+r.data()["id"].(string), s.access, nil).data(); job["updated"].(float64) != 1 {
		t.Fatalf("upsert report %v", job)
	}
	if l := dataList(h.do("GET", "/api/v1/admin/food-imports", s.access, nil)); len(l) != 2 {
		t.Fatalf("job list %v", l)
	}
	if r := h.do("POST", "/api/v1/admin/foods/import", s.access, map[string]any{"format": "csv", "content": "no,header\n"}); r.Status != 422 {
		t.Fatalf("bad csv %d", r.Status)
	}
	if ran, _ := im.RunNext(ctx); ran {
		t.Fatal("queue should be empty")
	}
}
