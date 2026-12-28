package app_test

import (
	"context"
	"fmt"
	"strings"
	"testing"

	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods"
	"github.com/nutriq/backend/internal/nutrition"
)

func names(r resp) []string {
	var out []string
	items, _ := r.data()["items"].([]any)
	for _, it := range items {
		out = append(out, it.(map[string]any)["name"].(string))
	}
	return out
}

func foodIDBySlug(h *harness, slug string) string {
	h.t.Helper()
	var id string
	if err := h.pool.QueryRow(context.Background(), `SELECT id::text FROM foods WHERE slug = $1`, slug).Scan(&id); err != nil {
		h.t.Fatalf("food %s: %v", slug, err)
	}
	return id
}

func dataList(r resp) []any { l, _ := r.Body["data"].([]any); return l }

func TestNutrientTableMatchesEngineDefaults(t *testing.T) {
	h := newHarness(t)
	ns, err := db.New(h.pool).ListNutrients(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(ns) != len(nutrition.DefaultNutrients) {
		t.Fatalf("%d nutrients in DB, %d in code", len(ns), len(nutrition.DefaultNutrients))
	}
	for i, n := range ns {
		d := nutrition.DefaultNutrients[i]
		if n.Code != d.Code || n.Unit != d.Unit || n.FdcNutrientID == nil || int(*n.FdcNutrientID) != d.FDCID {
			t.Errorf("row %d: db %s/%s, code %s/%s", i, n.Code, n.Unit, d.Code, d.Unit)
		}
	}
}

func TestFoodSearchHandlesNigerianSpellings(t *testing.T) {
	h := newHarness(t)
	s := h.signup("search@example.com")
	cases := map[string]string{
		"jollof":    "Jollof rice",
		"jolof":     "Jollof rice", // misspelling via trigram
		"moin moin": "Moi moi",
		"moinmoin":  "Moi moi",
		"àmàlà":     "Amala", // tone marks folded
		"garri":     "Eba",
		"iyan":      "Pounded yam",
		"boli":      "Roasted plantain (boli)",
		"dodo":      "Fried plantain (dodo)",
		"ogbono":    "Ogbono soup",
		"pepper so": "Fish pepper soup", // prefix match while typing
	}
	for q, want := range cases {
		r := h.do("GET", "/api/v1/foods/search?q="+strings.ReplaceAll(q, " ", "+"), s.access, nil)
		if r.Status != 200 {
			t.Fatalf("%q: %d %v", q, r.Status, r.Body)
		}
		got := names(r)
		found := false
		for _, n := range got {
			if strings.HasPrefix(strings.ToLower(n), strings.ToLower(want)) {
				found = true
			}
		}
		if !found {
			t.Errorf("%q: want %q in %v", q, want, got)
		}
	}
	// Recent searches are per user, newest first, and can be cleared.
	h.do("GET", "/api/v1/foods/search?q=pepper+so", s.access, nil)
	rec := h.do("GET", "/api/v1/foods/search/recent", s.access, nil)
	if l := dataList(rec); len(l) == 0 || l[0].(map[string]any)["query"] != "pepper so" {
		t.Fatalf("recent %v", rec.Body)
	}
	other := h.signup("other-search@example.com")
	if l := dataList(h.do("GET", "/api/v1/foods/search/recent", other.access, nil)); len(l) != 0 {
		t.Fatal("recent searches leaked across users")
	}
	if r := h.do("DELETE", "/api/v1/foods/search/recent", s.access, nil); r.Status != 204 {
		t.Fatalf("clear %d", r.Status)
	}
	if l := dataList(h.do("GET", "/api/v1/foods/search/recent", s.access, nil)); len(l) != 0 {
		t.Fatal("recent not cleared")
	}
	if r := h.do("GET", "/api/v1/foods/search?q=", s.access, nil); r.Status != 422 {
		t.Fatalf("empty q: %d", r.Status)
	}
	// tsquery operators cannot be injected.
	if r := h.do("GET", "/api/v1/foods/search?q=rice%27%3A*%7C!", s.access, nil); r.Status != 200 {
		t.Fatalf("operator query: %d", r.Status)
	}
}

func TestFoodFiltersAndSorting(t *testing.T) {
	h := newHarness(t)
	s := h.signup("filters@example.com")
	// Ingredient search finds dishes made with palm oil.
	got := names(h.do("GET", "/api/v1/foods?ingredient=palm+oil&limit=50", s.access, nil))
	for _, want := range []string{"Egusi soup", "Efo riro"} {
		found := false
		for _, n := range got {
			found = found || strings.HasPrefix(n, want)
		}
		if !found {
			t.Errorf("ingredient filter missing %s in %v", want, got)
		}
	}
	// Category includes subcategories: tubers contains the swallows.
	tubers := names(h.do("GET", "/api/v1/foods?category=tubers&limit=50", s.access, nil))
	if !strings.Contains(strings.Join(tubers, ","), "Eba") {
		t.Errorf("tubers should include swallows: %v", tubers)
	}
	for _, it := range h.do("GET", "/api/v1/foods?food_type=prepared_food&cuisine=nigerian&limit=50", s.access, nil).data()["items"].([]any) {
		m := it.(map[string]any)
		if m["food_type"] != "prepared_food" || m["cuisine"] != "Nigerian" {
			t.Fatalf("filter leak %v", m["name"])
		}
	}
	// Sorting by protein puts the highest first.
	items := h.do("GET", "/api/v1/foods?sort=protein_desc&has_nutrition=true&limit=5", s.access, nil).data()["items"].([]any)
	prev := 1e9
	for _, it := range items {
		p := it.(map[string]any)["per_100g"].(map[string]any)["protein_g"].(float64)
		if p > prev {
			t.Fatal("not sorted by protein")
		}
		prev = p
	}
	// Allergen filter uses the catalogue vocabulary; unknown codes are rejected.
	for _, n := range names(h.do("GET", "/api/v1/foods?exclude_allergens=peanut&limit=50&q=groundnut", s.access, nil)) {
		if strings.Contains(n, "Groundnuts") {
			t.Fatalf("peanut food returned: %s", n)
		}
	}
	if r := h.do("GET", "/api/v1/foods?exclude_allergens=kryptonite", s.access, nil); r.Status != 422 {
		t.Fatalf("unknown allergen %d", r.Status)
	}
	if r := h.do("GET", "/api/v1/foods?sort=random", s.access, nil); r.Status != 422 {
		t.Fatalf("bad sort %d", r.Status)
	}
	// Popular foods only reflect real usage: none yet.
	if l := dataList(h.do("GET", "/api/v1/foods/popular", s.access, nil)); len(l) != 0 {
		t.Fatalf("popular without usage: %v", l)
	}
	cats := dataList(h.do("GET", "/api/v1/foods/categories", s.access, nil))
	if len(cats) != 28 { // 16 top-level categories, breakfast, desserts and 10 subcategories
		t.Fatalf("%d categories", len(cats))
	}
}

// Popularity is counted by a job, one vote per person, and not again while the last count is recent.
func TestPopularFoodsAreCountedByTheJob(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	refresh := foods.RefreshPopularity(db.New(h.pool))
	rice, eba := foodIDBySlug(h, "white-rice-boiled"), foodIDBySlug(h, "eba")
	eat := func(user session, food string, times int, status string) {
		t.Helper()
		_, err := h.pool.Exec(ctx, `WITH p AS (
			INSERT INTO meal_plans (user_id, title, period, status, source, start_date, end_date, targets) VALUES ($1, 'x', 'daily', 'archived', 'engine', current_date, current_date, '{}') RETURNING id
		), m AS (
			INSERT INTO meals (plan_id, user_id, date, slot, scheduled_time, name, status)
			SELECT p.id, $1, current_date, 'lunch', '13:00', 'x', $4 FROM p, generate_series(1, $3::int) RETURNING id
		) INSERT INTO meal_items (meal_id, food_id, grams) SELECT id, $2, 100 FROM m`, user.userID, food, times, status)
		if err != nil {
			t.Fatal(err)
		}
	}
	a, b := h.signup("eats1@example.com"), h.signup("eats2@example.com")
	eat(a, rice, 1, "completed")
	eat(b, rice, 1, "completed")
	eat(a, eba, 5, "completed")
	eat(b, eba, 1, "planned") // only suggested
	popular := func() string {
		var out []string
		for _, f := range dataList(h.do("GET", "/api/v1/foods/popular", a.access, nil)) {
			m := f.(map[string]any)
			out = append(out, fmt.Sprintf("%v=%v", m["slug"], m["users"]))
		}
		return strings.Join(out, " ")
	}
	if err := refresh(ctx); err != nil {
		t.Fatal(err)
	}
	if got := popular(); got != "white-rice-boiled=2 eba=1" {
		t.Fatalf("popular = %q", got)
	}
	if first := names(h.do("GET", "/api/v1/foods?sort=popular&limit=2", a.access, nil)); len(first) != 2 || !strings.Contains(first[1], "Eba") {
		t.Errorf("sorted by popularity: %v", first)
	}
	eat(b, eba, 1, "completed")
	if err := refresh(ctx); err != nil {
		t.Fatal(err)
	}
	if got := popular(); got != "white-rice-boiled=2 eba=1" {
		t.Errorf("counted again too soon: %q", got)
	}
	if _, err := h.pool.Exec(ctx, `UPDATE food_popularity SET refreshed_at = now() - interval '7 hours'`); err != nil {
		t.Fatal(err)
	}
	if err := refresh(ctx); err != nil {
		t.Fatal(err)
	}
	if got := popular(); !strings.Contains(got, "eba=2") {
		t.Errorf("not counted again: %q", got)
	}
}

func TestFoodDetailShowsSourcesAndGaps(t *testing.T) {
	h := newHarness(t)
	s := h.signup("detail@example.com")
	rice := h.do("GET", "/api/v1/foods/"+foodIDBySlug(h, "white-rice-boiled"), s.access, nil).data()
	v := rice["verification"].(map[string]any)
	if v["status"] != "verified" || v["basis"] != "measured" {
		t.Fatalf("rice verification %v", v)
	}
	srcs := rice["sources"].([]any)
	if len(srcs) != 1 || srcs[0].(map[string]any)["slug"] != "usda-fdc-sr-legacy" {
		t.Fatalf("rice sources %v", srcs)
	}
	var energy map[string]any
	for _, n := range rice["nutrients"].([]any) {
		if n.(map[string]any)["code"] == "energy_kcal" {
			energy = n.(map[string]any)
		}
	}
	if energy["amount"].(float64) != 130 || !strings.Contains(energy["source_reference"].(string), "FDC 168878") {
		t.Fatalf("rice energy %v", energy)
	}
	// USDA's household measure is used: 1 cup cooked rice = 158 g.
	found := false
	for _, sv := range rice["servings"].([]any) {
		m := sv.(map[string]any)
		if m["label"] == "1 cup" && m["grams"].(float64) == 158 {
			found = true
		}
	}
	if !found {
		t.Fatalf("rice servings %v", rice["servings"])
	}
	jollof := h.do("GET", "/api/v1/foods/"+foodIDBySlug(h, "jollof-rice"), s.access, nil).data()
	if jv := jollof["verification"].(map[string]any); jv["basis"] != "estimated" || jv["status"] != "estimated" {
		t.Fatalf("jollof verification %v", jv)
	}
	if missing := jollof["missing_nutrients"].([]any); len(missing) == 0 {
		t.Fatal("jollof should report the nutrients it lacks")
	}
	ogbono := h.do("GET", "/api/v1/foods/"+foodIDBySlug(h, "ogbono-soup"), s.access, nil).data()
	if ogbono["per_100g"] != nil || ogbono["has_nutrition"] != false || ogbono["verification"].(map[string]any)["status"] != "incomplete" {
		t.Fatalf("ogbono should have no numbers: %v %v", ogbono["per_100g"], ogbono["verification"])
	}
	if al := ogbono["allergen_details"].([]any); len(al) != 2 {
		t.Fatalf("ogbono allergens %v", al)
	}
}

func TestServingsAndNutritionEndpoints(t *testing.T) {
	h := newHarness(t)
	s := h.verifiedUser("calc@example.com")
	rice := foodIDBySlug(h, "white-rice-boiled")
	sv := h.do("GET", "/api/v1/foods/"+rice+"/servings", s.access, nil).data()
	units := map[string]float64{}
	for _, c := range sv["conversions"].([]any) {
		m := c.(map[string]any)
		units[m["unit"].(string)] = m["grams_per_unit"].(float64)
	}
	if units["g"] != 1 || units["cup"] != 158 || units["tbsp"] != 9.88 {
		t.Fatalf("conversions %v", units)
	}
	if _, ok := units["piece"]; ok {
		t.Fatal("rice must not offer a piece conversion")
	}
	// Default serving, then a custom quantity.
	r := h.do("GET", "/api/v1/foods/"+rice+"/nutrition?quantity=250&unit=g", s.access, nil).data()
	tot := map[string]float64{}
	for _, a := range r["totals"].([]any) {
		m := a.(map[string]any)
		tot[m["code"].(string)] = m["amount"].(float64)
	}
	if tot["energy_kcal"] != 325 || tot["protein"] != 6.7 {
		t.Fatalf("250 g rice %v", tot)
	}
	if r := h.do("GET", "/api/v1/foods/"+rice+"/nutrition?quantity=1&unit=piece", s.access, nil); r.Status != 422 {
		t.Fatalf("piece of rice: %d", r.Status)
	}
	// POST /nutrition/calculate across foods, with a missing-data food.
	ogbono := foodIDBySlug(h, "ogbono-soup")
	calc := h.do("POST", "/api/v1/nutrition/calculate", s.access, map[string]any{"items": []map[string]any{
		{"food_id": rice, "quantity": 1, "unit": "cup"},
		{"food_id": ogbono, "quantity": 1, "unit": "bowl"},
	}})
	if calc.Status != 200 {
		t.Fatalf("calculate %d %v", calc.Status, calc.Body)
	}
	d := calc.data()
	if d["complete"] != false {
		t.Fatal("ogbono has no data: result must be incomplete")
	}
	codes := map[string]bool{}
	for _, w := range d["warnings"].([]any) {
		codes[w.(map[string]any)["code"].(string)] = true
	}
	if !codes["NO_NUTRITION_DATA"] || !codes["PARTIAL_TOTAL"] {
		t.Fatalf("warnings %v", codes)
	}
	if len(d["sources"].([]any)) == 0 {
		t.Fatal("sources not attributed")
	}
	// Recipe: rice + palm oil, 2 servings scaled to 4.
	palm := foodIDBySlug(h, "palm-oil")
	rec := h.do("POST", "/api/v1/recipes/calculate", s.access, map[string]any{
		"servings": 2, "scale_to_servings": 4, "cooked_weight_g": 500,
		"items": []map[string]any{{"food_id": rice, "quantity": 400, "unit": "g"}, {"food_id": palm, "quantity": 2, "unit": "tbsp"}},
	})
	if rec.Status != 200 {
		t.Fatalf("recipe %d %v", rec.Status, rec.Body)
	}
	scaled := rec.data()["scaled"].(map[string]any)
	if scaled["factor"].(float64) != 2 || scaled["items"].([]any)[0].(map[string]any)["quantity"].(float64) != 800 {
		t.Fatalf("scaled %v", scaled)
	}
	// Bad input is a 422 with the item index.
	bad := h.do("POST", "/api/v1/nutrition/calculate", s.access, map[string]any{"items": []map[string]any{{"food_id": rice, "quantity": -1, "unit": "g"}}})
	if bad.Status != 422 || bad.Body["error"].(map[string]any)["details"].(map[string]any)["items[0]"] == nil {
		t.Fatalf("bad quantity %d %v", bad.Status, bad.Body)
	}
	if r := h.do("POST", "/api/v1/nutrition/calculate", s.access, map[string]any{"items": []any{}}); r.Status != 422 {
		t.Fatalf("empty items %d", r.Status)
	}
}

func TestAdminCatalogueRequiresRoleAndAudits(t *testing.T) {
	h := newHarness(t)
	s := h.verifiedUser("admin@example.com")
	body := map[string]any{
		"slug": "kunu-zaki", "name": "Kunu zaki", "alternative_names": []string{"Kunu"}, "category": "beverages", "food_type": "beverage",
		"cuisine": "Nigerian", "country_code": "ng", "preparation_method": "fermented", "description": "Millet drink.",
		"ingredients": []map[string]any{{"name": "millet"}, {"name": "ginger"}},
		"nutrients": []map[string]any{
			{"code": "energy_kcal", "amount": 50, "basis": "estimated", "verification_status": "estimated", "source": "nutriq-recipe-estimate"},
			{"code": "protein", "amount": 1, "basis": "estimated", "verification_status": "estimated", "source": "nutriq-recipe-estimate"},
			{"code": "carbohydrate", "amount": 11, "basis": "estimated", "verification_status": "estimated", "source": "nutriq-recipe-estimate"},
			{"code": "fat", "amount": 0.3, "basis": "estimated", "verification_status": "estimated", "source": "nutriq-recipe-estimate"},
		},
		"servings":  []map[string]any{{"label": "1 bottle", "quantity": 1, "unit": "serving", "grams": 330, "basis": "estimated", "verification_status": "estimated", "source": "nutriq-recipe-estimate"}},
		"allergens": []map[string]any{}, "dietary_attributes": []map[string]any{{"code": "vegan", "value": true}}, "meal_roles": []string{"snack"},
	}
	if r := h.do("POST", "/api/v1/admin/foods", s.access, body); r.Status != 403 {
		t.Fatalf("non-admin create: %d", r.Status)
	}
	h.execFn(`UPDATE users SET role = 'nutrition_data_manager' WHERE id = $1`, s.userID)
	created := h.do("POST", "/api/v1/admin/foods", s.access, body)
	if created.Status != 201 {
		t.Fatalf("create %d %v", created.Status, created.Body)
	}
	id := created.data()["id"].(string)
	if created.data()["country_code"] != "NG" || created.data()["verification"].(map[string]any)["basis"] != "estimated" {
		t.Fatalf("created %v", created.data())
	}
	// Searchable immediately.
	if n := names(h.do("GET", "/api/v1/foods/search?q=kunu", s.access, nil)); len(n) == 0 {
		t.Fatal("new food not searchable")
	}
	// An estimate cannot be verified, at the API and in the database.
	rv := h.do("POST", "/api/v1/admin/foods/"+id+"/review", s.access, map[string]any{"verification_status": "verified"})
	if rv.Status != 422 {
		t.Fatalf("verify estimate: %d", rv.Status)
	}
	body["nutrients"].([]map[string]any)[0]["verification_status"] = "verified"
	if r := h.do("PUT", "/api/v1/admin/foods/"+id, s.access, body); r.Status != 422 {
		t.Fatalf("put verified estimate: %d", r.Status)
	}
	body["nutrients"].([]map[string]any)[0]["verification_status"] = "estimated"
	// Implausible values are rejected.
	body["nutrients"].([]map[string]any)[2]["amount"] = 120
	if r := h.do("PUT", "/api/v1/admin/foods/"+id, s.access, body); r.Status != 422 {
		t.Fatalf("120 g carbs per 100 g: %d", r.Status)
	}
	body["nutrients"].([]map[string]any)[2]["amount"] = 11
	// A servings unit must be known.
	body["servings"].([]map[string]any)[0]["unit"] = "calabash"
	if r := h.do("PUT", "/api/v1/admin/foods/"+id, s.access, body); r.Status != 422 {
		t.Fatalf("unknown unit: %d", r.Status)
	}
	body["servings"].([]map[string]any)[0]["unit"] = "serving"
	body["name"] = "Kunu zaki (millet drink)"
	if r := h.do("PUT", "/api/v1/admin/foods/"+id, s.access, body); r.Status != 200 {
		t.Fatalf("update %d %v", r.Status, r.Body)
	}
	if r := h.do("POST", "/api/v1/admin/foods/"+id+"/archive", s.access, nil); r.Status != 200 {
		t.Fatalf("archive %d", r.Status)
	}
	if r := h.do("GET", "/api/v1/foods/"+id, s.access, nil); r.Status != 404 {
		t.Fatalf("archived food visible: %d", r.Status)
	}
	if r := h.do("GET", "/api/v1/admin/foods/"+id, s.access, nil); r.Status != 200 {
		t.Fatalf("admin get archived: %d", r.Status)
	}
	audit := dataList(h.do("GET", "/api/v1/admin/foods/"+id+"/audit", s.access, nil))
	if len(audit) != 3 { // create, update, status
		t.Fatalf("audit %v", audit)
	}
	// Revoking the role takes effect on the next request.
	h.execFn(`UPDATE users SET role = 'user' WHERE id = $1`, s.userID)
	if r := h.do("GET", "/api/v1/admin/foods", s.access, nil); r.Status != 403 {
		t.Fatalf("revoked role: %d", r.Status)
	}
}
