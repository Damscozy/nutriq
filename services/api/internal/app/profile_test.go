package app_test

import (
	"fmt"
	"testing"
)

// stepBodies are valid answers for onboarding steps 1-8.
func stepBodies() map[int]map[string]any {
	return map[int]map[string]any{
		1: {"full_name": "Tunde Bakare", "date_of_birth": "1995-05-20", "biological_sex": "male", "country_code": "NG",
			"region": "LA", "language": "en-NG", "weight_unit": "kg", "height_unit": "cm"},
		2: {"height_cm": 178, "weight_kg": 64, "target_weight_kg": 72},
		3: {"goal": "gain_weight", "secondary_goals": []string{"more_protein", "meal_consistency"}, "goal_description": "Put on some healthy weight"},
		4: {"activity_level": "light", "exercise_days_per_week": 2, "work_routine": "office_day"},
		5: {"food_categories": []string{"nigerian", "seafood"}, "cuisines": []string{"Yoruba"}, "food_preference_notes": "Love efo riro"},
		6: {"dietary_restrictions": []map[string]any{{"restriction": "halal"}}, "allergy_status": "none_known", "allergies": []any{}},
		7: {"meal_frequency": 3, "wake_time": "06:30", "sleep_time": "22:30", "timezone": "Africa/Lagos",
			"meal_preferences": map[string]any{"breakfast": "light", "lunch": "regular", "dinner": "regular", "snacks": "one"},
			"meal_slots": []map[string]any{
				{"slot": "breakfast", "label": "Breakfast", "time": "07:30", "enabled": true},
				{"slot": "lunch", "label": "Lunch", "time": "13:00", "enabled": true},
				{"slot": "dinner", "label": "Dinner", "time": "19:30", "enabled": true},
			}},
		8: {"budget_period": "daily", "budget_amount": 4000, "budget_min_amount": 2500, "currency": "NGN"},
	}
}

// onboarded returns a verified user who completed all 9 steps, with jollof as a favourite.
func onboarded(t *testing.T, h *harness, email string) session {
	t.Helper()
	s := h.verifiedUser(email)
	for n := 1; n <= 8; n++ {
		if r := h.do("PUT", fmt.Sprintf("/api/v1/onboarding/step/%d", n), s.access, stepBodies()[n]); r.Status != 200 {
			t.Fatalf("step %d: %d %v", n, r.Status, r.Body)
		}
	}
	if r := h.do("POST", "/api/v1/onboarding/complete", s.access, map[string]any{}); r.Status != 200 {
		t.Fatalf("complete: %d %v", r.Status, r.Body)
	}
	fr := h.do("GET", "/api/v1/foods?q=jollof", s.access, nil)
	jollof := obj(list(fr.data()["items"])[0])
	if r := h.do("PUT", "/api/v1/preferences", s.access, map[string]any{"favourite_food_ids": []string{jollof["id"].(string)},
		"disliked_food_ids": []string{}, "excluded_ingredients": []string{"beans"}, "intolerances": []string{}}); r.Status != 200 {
		t.Fatalf("preferences: %d %v", r.Status, r.Body)
	}
	return s
}

func details(r resp) map[string]any {
	d, _ := r.Body["error"].(map[string]any)["details"].(map[string]any)
	return d
}

func TestOnboardingStepsAndResume(t *testing.T) {
	h := newHarness(t)
	s := h.signup("tunde@example.com")

	st := h.do("GET", "/api/v1/onboarding", s.access, nil).data()
	if st["current_step"].(float64) != 1 || st["completed"] != false || len(list(st["completed_steps"])) != 0 {
		t.Fatalf("initial: %v", st)
	}
	// The profile starts from Nigerian defaults with allergies UNKNOWN (not "none").
	p := obj(st["profile"])
	if p["country_code"] != "NG" || p["currency"] != "NGN" || p["weight_unit"] != "kg" || p["allergy_status"] != "unknown" || p["full_name"] != "Ada Obi" {
		t.Fatalf("defaults: %v", p)
	}

	// Steps 1-3, then "close the app": progress survives and resumes at step 4 with a client draft.
	for n := 1; n <= 3; n++ {
		if r := h.do("PUT", fmt.Sprintf("/api/v1/onboarding/step/%d", n), s.access, stepBodies()[n]); r.Status != 200 {
			t.Fatalf("step %d: %d %v", n, r.Status, r.Body)
		}
	}
	if r := h.do("PUT", "/api/v1/onboarding/progress", s.access, map[string]any{"current_step": 4, "data": map[string]any{"activity_level": "moderate"}}); r.Status != 200 {
		t.Fatalf("progress: %v", r.Body)
	}
	st = h.do("GET", "/api/v1/onboarding", s.access, nil).data()
	if st["current_step"].(float64) != 4 || len(list(st["completed_steps"])) != 3 || obj(st["data"])["activity_level"] != "moderate" {
		t.Fatalf("resume: %v", st)
	}
	p = obj(st["profile"])
	if p["full_name"] != "Tunde Bakare" || p["region"] != "LA" || p["weight_kg"].(float64) != 64 || p["goal"] != "gain_weight" {
		t.Fatalf("saved steps: %v", p)
	}
	if r := h.do("GET", "/api/v1/auth/me", s.access, nil); r.data()["full_name"] != "Tunde Bakare" || r.data()["first_name"] != "Tunde" {
		t.Fatalf("name not synced to user: %v", r.Body)
	}

	// Validation failures come back per field.
	bad := h.do("PUT", "/api/v1/onboarding/step/2", s.access, map[string]any{"height_cm": 900, "weight_kg": 5})
	if bad.Status != 422 || details(bad)["height_cm"] == nil || details(bad)["weight_kg"] == nil {
		t.Fatalf("measurements validation: %d %v", bad.Status, bad.Body)
	}
	if r := h.do("PUT", "/api/v1/onboarding/step/1", s.access, map[string]any{"region": "XX"}); r.Status != 422 || details(r)["region"] == nil {
		t.Fatalf("state validation: %d %v", r.Status, r.Body)
	}
	if r := h.do("PUT", "/api/v1/onboarding/step/3", s.access, map[string]any{"goal": "lose_weight", "diet": "keto"}); r.Status != 422 || details(r)["diet"] == nil {
		t.Fatalf("unknown field: %d %v", r.Status, r.Body)
	}
	if r := h.do("PUT", "/api/v1/onboarding/step/12", s.access, map[string]any{}); r.Status != 404 {
		t.Fatalf("bad step: %d", r.Status)
	}
	if r := h.do("PUT", "/api/v1/onboarding/progress", s.access, map[string]any{"current_step": 12}); r.Status != 422 {
		t.Fatalf("bad progress step: %d", r.Status)
	}

	// Step 6 must answer the allergy question; completing without it is refused.
	if r := h.do("PUT", "/api/v1/onboarding/step/6", s.access, map[string]any{"dietary_restrictions": []any{}}); r.Status != 422 {
		t.Fatalf("allergy answer not required: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/onboarding/complete", s.access, map[string]any{}); r.Status != 422 || details(r)["allergy_status"] == nil {
		t.Fatalf("complete without allergy answer: %d %v", r.Status, r.Body)
	}

	// Measurements and budget are skippable with an empty object.
	for _, n := range []int{4, 5, 6, 7} {
		if r := h.do("PUT", fmt.Sprintf("/api/v1/onboarding/step/%d", n), s.access, stepBodies()[n]); r.Status != 200 {
			t.Fatalf("step %d: %d %v", n, r.Status, r.Body)
		}
	}
	if r := h.do("PUT", "/api/v1/onboarding/step/8", s.access, map[string]any{}); r.Status != 200 {
		t.Fatalf("skip budget: %d %v", r.Status, r.Body)
	}
	if r := h.do("PUT", "/api/v1/onboarding/step/9", s.access, map[string]any{}); r.Status != 200 {
		t.Fatalf("review: %d %v", r.Status, r.Body)
	}
	r := h.do("POST", "/api/v1/onboarding/complete", s.access, map[string]any{})
	if r.Status != 200 || obj(r.data()["user"])["onboarding_completed"] != true || obj(r.data()["profile"])["onboarding_completed_at"] == nil {
		t.Fatalf("complete: %d %v", r.Status, r.Body)
	}
	targets := obj(r.data()["targets"])
	if targets["method"] != "mifflin_st_jeor" || targets["calories"].(float64) < 1500 {
		t.Fatalf("targets: %v", targets)
	}
	st = h.do("GET", "/api/v1/onboarding", s.access, nil).data()
	if st["completed"] != true || len(list(st["completed_steps"])) != 9 {
		t.Fatalf("final state: %v", st)
	}
	// History: one measurement row from onboarding, change log holds field names but no values.
	if n := h.count(`SELECT count(*) FROM body_measurements WHERE user_id = $1 AND source = 'onboarding' AND height_cm = 178`, s.userID); n != 1 {
		t.Fatalf("measurement history rows: %d", n)
	}
	if n := h.count(`SELECT count(*) FROM profile_change_log WHERE user_id = $1 AND source = 'onboarding' AND 'goal' = ANY(fields)`, s.userID); n != 1 {
		t.Fatalf("change log: %d", n)
	}
	if n := h.count(`SELECT count(*) FROM profile_change_log WHERE user_id = $1 AND array_to_string(fields, ',') LIKE '%halal%'`, s.userID); n != 0 {
		t.Fatal("change log contains values")
	}
}

func TestProfileSectionsAllergiesAndIsolation(t *testing.T) {
	h := newHarness(t)
	s := onboarded(t, h, "owner@example.com")
	other := onboarded(t, h, "other@example.com")

	h.execFn(`INSERT INTO meal_plans (user_id, title, status, period, start_date, end_date, source, targets)
		VALUES ($1, 'Test', 'active', 'weekly', current_date, current_date + 6, 'engine', '{}')`, s.userID)

	// Allergies and restrictions are stored separately and take effect immediately (plans flagged).
	r := h.do("PATCH", "/api/v1/profile/allergies", s.access, map[string]any{"allergy_status": "has_allergies", "allergies": []map[string]any{
		{"allergen": "peanut", "severity": "severe", "notes": "Carries an EpiPen"},
		{"allergen": "custom", "custom_name": "Sesame", "severity": "moderate"},
	}})
	if r.Status != 200 || len(list(r.data()["plans_flagged"])) != 1 || r.Header.Get("X-Plans-Flagged") == "" {
		t.Fatalf("allergies: %d %v", r.Status, r.Body)
	}
	p := obj(r.data()["profile"])
	if len(list(p["allergies"])) != 2 || len(list(p["dietary_restrictions"])) != 1 || p["allergy_status"] != "has_allergies" {
		t.Fatalf("profile after allergies: %v", p)
	}
	if h.count(`SELECT count(*) FROM user_allergies WHERE user_id = $1`, s.userID) != 2 ||
		h.count(`SELECT count(*) FROM user_dietary_restrictions WHERE user_id = $1`, s.userID) != 1 {
		t.Fatal("allergies and restrictions not in their own tables")
	}
	if r := h.do("PATCH", "/api/v1/profile/allergies", s.access, map[string]any{"allergy_status": "none_known"}); r.Status != 422 {
		t.Fatalf("none_known with allergies accepted: %d", r.Status)
	}
	if r := h.do("PATCH", "/api/v1/profile/restrictions", s.access, map[string]any{"dietary_restrictions": []map[string]any{{"restriction": "peanut"}}}); r.Status != 422 {
		t.Fatalf("allergen accepted as a restriction: %d", r.Status)
	}
	r = h.do("PATCH", "/api/v1/profile/restrictions", s.access, map[string]any{"dietary_restrictions": []map[string]any{
		{"restriction": "vegetarian"}, {"restriction": "other", "details": "No palm oil"}}})
	if r.Status != 200 || len(list(obj(r.data()["profile"])["dietary_restrictions"])) != 2 {
		t.Fatalf("restrictions: %d %v", r.Status, r.Body)
	}

	// Section PATCH is partial; read-only and cross-section fields are rejected.
	r = h.do("PATCH", "/api/v1/profile/measurements", s.access, map[string]any{"weight_kg": 65.25})
	p = obj(r.data()["profile"])
	if r.Status != 200 || p["weight_kg"].(float64) != 65.3 || p["height_cm"].(float64) != 178 || p["goal"] != "gain_weight" {
		t.Fatalf("partial patch: %d %v", r.Status, r.Body)
	}
	if h.count(`SELECT count(*) FROM body_measurements WHERE user_id = $1`, s.userID) != 2 {
		t.Fatal("measurement change should add a history row, not overwrite")
	}
	for path, body := range map[string]map[string]any{
		"/api/v1/profile/goals":  {"goal": "lose_weight", "allergies": []any{}},
		"/api/v1/profile":        {"updated_at": "x"},
		"/api/v1/profile/budget": {"onboarding_completed_at": "2020-01-01T00:00:00Z"},
	} {
		if r := h.do("PATCH", path, s.access, body); r.Status != 422 {
			t.Errorf("%s accepted %v: %d", path, body, r.Status)
		}
	}
	if r := h.do("PATCH", "/api/v1/profile", s.access, map[string]any{"theme": "dark"}); r.Status != 200 || obj(r.data()["profile"])["theme"] != "dark" {
		t.Fatalf("settings patch: %d %v", r.Status, r.Body)
	}
	if r := h.do("PATCH", "/api/v1/profile/budget", s.access, map[string]any{"budget_period": "monthly", "budget_amount": 90000, "budget_min_amount": 60000}); r.Status != 200 {
		t.Fatalf("monthly budget: %d %v", r.Status, r.Body)
	}
	if r := h.do("PATCH", "/api/v1/profile/personal", s.access, map[string]any{"weight_unit": "lb", "height_unit": "ft_in"}); r.Status != 200 ||
		obj(r.data()["profile"])["weight_unit"] != "lb" || obj(r.data()["profile"])["weight_kg"].(float64) != 65.3 {
		t.Fatalf("units are display preferences only: %v", r.Body)
	}
	if r := h.do("PATCH", "/api/v1/profile/nonsense", s.access, map[string]any{}); r.Status != 404 {
		t.Fatalf("unknown section: %d", r.Status)
	}

	// PUT /profile replaces every section at once and requires all of them.
	full := map[string]any{}
	names := map[int]string{1: "personal", 2: "measurements", 3: "goals", 4: "activity", 5: "preferences", 7: "meal_routine", 8: "budget"}
	for n, name := range names {
		full[name] = stepBodies()[n]
	}
	full["restrictions"] = map[string]any{"dietary_restrictions": []any{}}
	full["allergies"] = map[string]any{"allergy_status": "none_known", "allergies": []any{}}
	if r := h.do("PUT", "/api/v1/profile", s.access, map[string]any{"personal": stepBodies()[1]}); r.Status != 422 || details(r)["budget"] == nil {
		t.Fatalf("partial PUT accepted: %d %v", r.Status, r.Body)
	}
	r = h.do("PUT", "/api/v1/profile", s.access, full)
	if r.Status != 200 || obj(r.data()["profile"])["allergy_status"] != "none_known" || len(list(obj(r.data()["profile"])["allergies"])) != 0 {
		t.Fatalf("PUT profile: %d %v", r.Status, r.Body)
	}

	// Isolation: the other user's profile is untouched and every endpoint is scoped to the caller's token.
	op := h.do("GET", "/api/v1/profile", other.access, nil).data()
	if op["full_name"] != "Tunde Bakare" || op["theme"] != "system" || len(list(op["allergies"])) != 0 || op["budget_period"] != "daily" {
		t.Fatalf("other user's profile changed: %v", op)
	}
	if h.count(`SELECT count(*) FROM profile_change_log WHERE user_id = $1 AND source = 'profile'`, other.userID) != 0 {
		t.Fatal("changes logged against the wrong user")
	}
	if r := h.do("GET", "/api/v1/profile", "", nil); r.Status != 401 {
		t.Fatalf("anonymous profile read: %d", r.Status)
	}
}

func TestMealPlansNeedAllergyAnswer(t *testing.T) {
	h := newHarness(t)
	s := h.verifiedUser("noanswer@example.com")
	for _, n := range []int{1, 2, 3, 4} {
		h.do("PUT", fmt.Sprintf("/api/v1/onboarding/step/%d", n), s.access, stepBodies()[n])
	}
	r := h.do("POST", "/api/v1/meal-plans/generate", s.access, map[string]any{"period": "daily", "start_date": lagosToday().Format("2006-01-02"), "use_ai": false, "confirmed": true})
	if r.Status != 422 || details(r)["allergy_status"] == nil {
		t.Fatalf("plan generated without an allergy answer: %d %v", r.Status, r.Body)
	}
}
