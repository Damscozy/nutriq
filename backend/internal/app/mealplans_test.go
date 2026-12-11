package app_test

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

func list(v any) []any         { l, _ := v.([]any); return l }
func obj(v any) map[string]any { m, _ := v.(map[string]any); return m }

func lagosToday() time.Time {
	loc, _ := time.LoadLocation("Africa/Lagos")
	return time.Now().In(loc)
}

func onboarded(t *testing.T, h *harness, email string) session {
	s := h.verifiedUser(email)
	fr := h.do("GET", "/api/v1/foods?q=jollof", s.access, nil)
	jollof := obj(list(fr.data()["items"])[0])
	if r := h.do("POST", "/api/v1/onboarding/complete", s.access, onboardingSubmission(jollof["id"].(string))); r.Status != 200 {
		t.Fatalf("onboarding: %d %v", r.Status, r.Body)
	}
	return s
}

func allMeals(plan map[string]any) []map[string]any {
	var out []map[string]any
	for _, d := range list(plan["days"]) {
		for _, m := range list(obj(d)["meals"]) {
			out = append(out, obj(m))
		}
	}
	return out
}

func TestMealPlanLifecycle(t *testing.T) {
	h := newHarness(t)
	s := onboarded(t, h, "plan@example.com")
	today := lagosToday().Format(time.DateOnly)

	// Unverified users cannot reach plans.
	u := h.signup("unverified@example.com")
	if r := h.do("GET", "/api/v1/meal-plans", u.access, nil); r.Status != 403 {
		t.Fatalf("unverified: %d", r.Status)
	}

	// Consent and AI configuration are enforced; no silent fallback.
	if r := h.do("POST", "/api/v1/meal-plans/generate", s.access, map[string]any{"period": "weekly", "start_date": today, "use_ai": false}); r.Status != 422 {
		t.Fatalf("unconfirmed: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/meal-plans/generate", s.access, map[string]any{"period": "weekly", "start_date": today, "confirmed": true}); r.Status != 503 || r.errCode() != "AI_NOT_CONFIGURED" {
		t.Fatalf("ai: %d %v", r.Status, r.Body)
	}
	if r := h.do("POST", "/api/v1/meal-plans/generate", s.access, map[string]any{"period": "weekly", "start_date": "2000-01-01", "use_ai": false, "confirmed": true}); r.Status != 422 {
		t.Fatalf("past start: %d", r.Status)
	}

	r := h.do("POST", "/api/v1/meal-plans/generate", s.access, map[string]any{"period": "weekly", "start_date": today, "use_ai": false, "confirmed": true})
	if r.Status != 201 {
		t.Fatalf("generate: %d %v", r.Status, r.Body)
	}
	plan := r.data()
	planID := plan["id"].(string)
	if plan["status"] != "draft" || plan["source"] != "engine" || len(list(plan["days"])) != 7 || plan["validation"] == nil {
		t.Fatalf("plan: %v", plan)
	}
	meals := allMeals(plan)
	if len(meals) != 21 {
		t.Fatalf("meals: %d", len(meals))
	}
	for _, m := range meals {
		if m["review_status"] != "pending" || len(list(m["items"])) == 0 {
			t.Fatalf("meal: %v", m)
		}
		for _, it := range list(m["items"]) {
			if strings.Contains(strings.ToLower(obj(it)["food_name"].(string)), "bean") {
				t.Fatalf("excluded ingredient planned: %v", obj(it)["food_name"])
			}
		}
	}

	// Other users cannot see it.
	other := onboarded(t, h, "other@example.com")
	if r := h.do("GET", "/api/v1/meal-plans/"+planID, other.access, nil); r.Status != 404 {
		t.Fatalf("cross-user read: %d", r.Status)
	}

	// Not ready until every meal is accepted.
	if r := h.do("POST", "/api/v1/meal-plans/"+planID+"/activate", s.access, nil); r.Status != 409 || r.errCode() != "PLAN_NOT_READY" {
		t.Fatalf("activate early: %d %v", r.Status, r.Body)
	}
	first := meals[0]["id"].(string)
	base := "/api/v1/meal-plans/" + planID + "/meals/"
	if r := h.do("POST", base+first+"/review", s.access, map[string]any{"decision": "reject"}); r.Status != 200 || r.data()["review_status"] != "rejected" {
		t.Fatalf("reject: %v", r.Body)
	}
	r = h.do("POST", base+first+"/replace", s.access, map[string]any{"reason": "not in the mood"})
	if r.Status != 200 || r.data()["review_status"] != "pending" || r.data()["id"] != first {
		t.Fatalf("replace: %d %v", r.Status, r.Body)
	}
	if !strings.Contains(r.data()["recommendation_reason"].(string), "not in the mood") {
		t.Fatalf("reason: %v", r.data()["recommendation_reason"])
	}
	for _, m := range meals {
		if r := h.do("POST", base+m["id"].(string)+"/review", s.access, map[string]any{"decision": "accept"}); r.Status != 200 {
			t.Fatalf("accept: %v", r.Body)
		}
	}
	r = h.do("POST", "/api/v1/meal-plans/"+planID+"/validate", s.access, nil)
	if r.Status != 200 || r.data()["valid"] != true {
		t.Fatalf("validate: %v", r.Body)
	}
	r = h.do("POST", "/api/v1/meal-plans/"+planID+"/activate", s.access, nil)
	if r.Status != 200 || r.data()["status"] != "active" || r.data()["activated_at"] == nil {
		t.Fatalf("activate: %d %v", r.Status, r.Body)
	}
	if r := h.do("POST", base+first+"/review", s.access, map[string]any{"decision": "accept"}); r.Status != 409 {
		t.Fatalf("review after activation: %d", r.Status)
	}
	if r := h.do("GET", "/api/v1/meal-plans/active", s.access, nil); r.Status != 200 || r.data()["id"] != planID {
		t.Fatalf("active: %v", r.Body)
	}
	if r := h.do("GET", "/api/v1/meal-plans?status=active", s.access, nil); r.Status != 200 {
		t.Fatalf("list: %v", r.Body)
	}

	// Meals of the active plan.
	end := lagosToday().AddDate(0, 0, 6).Format(time.DateOnly)
	r = h.do("GET", "/api/v1/meals?from="+today+"&to="+end, s.access, nil)
	ml, _ := r.Body["data"].([]any)
	if r.Status != 200 || len(ml) != 21 {
		t.Fatalf("meals range: %d %d", r.Status, len(ml))
	}
	if r := h.do("GET", "/api/v1/meals?from="+today+"&to=2099-01-01", s.access, nil); r.Status != 422 {
		t.Fatalf("range cap: %d", r.Status)
	}

	// Idempotent, last-writer-wins meal actions.
	mealID := obj(ml[0])["id"].(string)
	now := time.Now().UTC()
	c1 := uuid.NewString()
	act := func(action, client string, at time.Time) resp {
		return h.do("POST", "/api/v1/meals/"+mealID+"/"+action, s.access, map[string]any{"client_id": client, "occurred_at": at.Format(time.RFC3339)})
	}
	if r := act("complete", c1, now); r.Status != 200 || r.data()["status"] != "completed" || r.data()["completed_at"] == nil {
		t.Fatalf("complete: %v", r.Body)
	}
	if r := act("complete", c1, now); r.Status != 200 || r.data()["status"] != "completed" {
		t.Fatalf("replay: %v", r.Body)
	}
	if r := act("skip", c1, now); r.Status != 409 {
		t.Fatalf("client id reuse: %d", r.Status)
	}
	if r := act("reset", uuid.NewString(), now.Add(-time.Hour)); r.data()["status"] != "completed" {
		t.Fatalf("stale action must not win: %v", r.Body)
	}
	if r := act("skip", uuid.NewString(), now.Add(time.Minute)); r.data()["status"] != "skipped" {
		t.Fatalf("newer action wins: %v", r.Body)
	}
	if r := act("complete", uuid.NewString(), now.Add(time.Hour)); r.Status != 422 {
		t.Fatalf("future occurred_at: %d", r.Status)
	}
	if r := act("complete", uuid.NewString(), now.Add(2*time.Minute)); r.data()["status"] != "completed" {
		t.Fatalf("complete again: %v", r.Body)
	}
	if r := h.do("POST", "/api/v1/meals/"+mealID+"/complete", other.access, map[string]any{"client_id": uuid.NewString(), "occurred_at": now.Format(time.RFC3339)}); r.Status != 404 {
		t.Fatalf("cross-user action: %d", r.Status)
	}

	// Substitution on an upcoming meal.
	target := obj(ml[1])
	itemID := obj(list(target["items"])[0])["id"].(string)
	subsPath := fmt.Sprintf("/api/v1/meals/%s/items/%s/substitutes?limit=5", target["id"], itemID)
	r = h.do("GET", subsPath, s.access, nil)
	subs, _ := r.Body["data"].([]any)
	if r.Status != 200 || len(subs) == 0 || len(subs) > 5 {
		t.Fatalf("substitutes: %d %v", r.Status, r.Body)
	}
	sub := obj(subs[0])
	g := sub["grams"].(float64)
	if g < 20 || g > 600 || sub["match_basis"] == nil || sub["delta"] == nil {
		t.Fatalf("substitute shape: %v", sub)
	}
	for _, sv := range subs {
		if strings.Contains(strings.ToLower(obj(obj(sv)["food"])["name"].(string)), "bean") {
			t.Fatal("substitute violates exclusion")
		}
	}
	newFood := obj(sub["food"])["id"].(string)
	r = h.do("POST", fmt.Sprintf("/api/v1/meals/%s/items/%s/substitute", target["id"], itemID), s.access, map[string]any{"food_id": newFood})
	if r.Status != 200 || obj(list(r.data()["items"])[0])["food_id"] != newFood {
		t.Fatalf("substitute: %d %v", r.Status, r.Body)
	}
	beans := obj(list(h.do("GET", "/api/v1/foods?q=beans", s.access, nil).data()["items"])[0])["id"]
	if r := h.do("POST", fmt.Sprintf("/api/v1/meals/%s/items/%s/substitute", target["id"], itemID), s.access, map[string]any{"food_id": beans}); r.Status != 422 {
		t.Fatalf("excluded substitute accepted: %d", r.Status)
	}

	// Favourites and time changes.
	if r := h.do("PATCH", "/api/v1/meals/"+mealID, s.access, map[string]any{"is_favourite": true, "scheduled_time": "07:45"}); r.Status != 200 || r.data()["is_favourite"] != true || r.data()["scheduled_time"] != "07:45" {
		t.Fatalf("patch meal: %v", r.Body)
	}
	if r := h.do("GET", "/api/v1/meals/favourites", s.access, nil); len(list(r.Body["data"])) != 1 {
		t.Fatalf("favourites: %v", r.Body)
	}

	// Schedule update moves future planned meals.
	sched := h.do("GET", "/api/v1/schedule", s.access, nil)
	slots := list(sched.data()["slots"])
	for _, sl := range slots {
		if obj(sl)["slot"] == "dinner" {
			obj(sl)["time"] = "20:15"
		}
	}
	r = h.do("PUT", "/api/v1/schedule", s.access, map[string]any{"slots": slots})
	if r.Status != 200 || r.data()["meals_updated"].(float64) < 6 {
		t.Fatalf("schedule: %d %v", r.Status, r.Body)
	}
	if r := h.do("PUT", "/api/v1/schedule", s.access, map[string]any{"slots": []any{}}); r.Status != 422 || obj(obj(r.Body["error"])["details"])["slots"] == nil {
		t.Fatalf("empty schedule: %d %v", r.Status, r.Body)
	}

	// Dashboard.
	r = h.do("GET", "/api/v1/dashboard", s.access, nil)
	d := r.data()
	if r.Status != 200 || d["date"] != today || len(list(d["meals"])) != 3 || obj(d["active_plan"])["id"] != planID {
		t.Fatalf("dashboard: %d %v", r.Status, r.Body)
	}
	if obj(d["completion"])["completed"].(float64) != 1 || obj(d["consumed"])["calories"].(float64) <= 0 || len(list(obj(d["week"])["days"])) != 7 {
		t.Fatalf("dashboard numbers: %v", d)
	}

	// Changing a critical restriction suspends the active plan until it is revalidated.
	prefs := h.do("GET", "/api/v1/preferences", s.access, nil).data()
	delete(prefs, "updated_at")
	prefs["excluded_ingredients"] = []string{"beans", "pork"}
	if r := h.do("PUT", "/api/v1/preferences", s.access, prefs); r.Status != 200 {
		t.Fatalf("prefs: %v", r.Body)
	}
	if r := h.do("GET", "/api/v1/meal-plans/active", s.access, nil); r.Status != 404 {
		t.Fatalf("flagged plan still active: %d", r.Status)
	}
	if d := h.do("GET", "/api/v1/dashboard", s.access, nil).data(); obj(d["flagged_plan"])["id"] != planID {
		t.Fatalf("dashboard flagged: %v", d["flagged_plan"])
	}
	if r := h.do("POST", "/api/v1/meal-plans/"+planID+"/activate", s.access, nil); r.errCode() != "PLAN_NEEDS_REVALIDATION" {
		t.Fatalf("activate flagged: %v", r.Body)
	}
	r = h.do("POST", "/api/v1/meal-plans/"+planID+"/revalidate", s.access, nil)
	if r.Status != 200 || r.data()["status"] != "active" {
		t.Fatalf("revalidate: %d %v", r.Status, r.Body)
	}

	// Deletion rules.
	if r := h.do("DELETE", "/api/v1/meal-plans/"+planID, s.access, nil); r.Status != 409 {
		t.Fatalf("delete active: %d", r.Status)
	}
	r = h.do("POST", "/api/v1/meal-plans/generate", s.access, map[string]any{"period": "monthly", "start_date": today, "use_ai": false, "confirmed": true})
	if r.Status != 201 || !strings.Contains(r.data()["title"].(string), "7-day rotation") || len(list(r.data()["days"])) < 28 {
		t.Fatalf("monthly: %d %v", r.Status, r.data()["title"])
	}
	if r := h.do("DELETE", "/api/v1/meal-plans/"+r.data()["id"].(string), s.access, nil); r.Status != 204 {
		t.Fatalf("delete draft: %d", r.Status)
	}
}

func TestMealPlanNeedsCompleteProfile(t *testing.T) {
	h := newHarness(t)
	s := h.verifiedUser("incomplete@example.com")
	r := h.do("POST", "/api/v1/meal-plans/generate", s.access, map[string]any{"period": "daily", "start_date": lagosToday().Format(time.DateOnly), "use_ai": false, "confirmed": true})
	if r.Status != 422 || obj(obj(r.Body["error"])["details"])["profile"] == nil {
		t.Fatalf("expected profile error: %d %v", r.Status, r.Body)
	}
	if r := h.do("GET", "/api/v1/dashboard", s.access, nil); r.Status != 200 || r.data()["active_plan"] != nil {
		t.Fatalf("empty dashboard: %d %v", r.Status, r.Body)
	}
}
