package app_test

import "testing"

func TestRecommendations(t *testing.T) {
	h := newHarness(t)
	s := onboarded(t, h, "recs@example.com") // halal, no known allergies, jollof favourite, NG
	// A mild peanut allergy: peanut foods are excluded, so no suggestion may be anything but eligible.
	if r := h.do("PATCH", "/api/v1/profile/allergies", s.access, map[string]any{"allergy_status": "has_allergies",
		"allergies": []map[string]any{{"allergen": "peanut", "severity": "mild"}}}); r.Status != 200 {
		t.Fatalf("allergy: %d %v", r.Status, r.Body)
	}
	r := h.do("GET", "/api/v1/recommendations/foods?slot=lunch&limit=50", s.access, nil)
	if r.Status != 200 {
		t.Fatalf("recs: %d %v", r.Status, r.Body)
	}
	sugg := list(r.data()["suggestions"])
	if len(sugg) == 0 || obj(r.data()["filtered"])["safety"].(float64) == 0 {
		t.Fatalf("suggestions %d, filtered %v", len(sugg), r.data()["filtered"])
	}
	for _, x := range sugg {
		id := obj(x)["food_id"].(string)
		el := h.do("GET", "/api/v1/foods/"+id+"/eligibility", s.access, nil).data()
		if el["status"] != "eligible" {
			t.Fatalf("suggested %s with eligibility %v", obj(x)["name"], el["status"])
		}
		score, sum := obj(x)["score"].(float64), 0.0
		for _, rs := range list(obj(x)["reasons"]) {
			sum += obj(rs)["weight"].(float64)
		}
		if diff := score - sum; diff > 0.011 || diff < -0.011 {
			t.Fatalf("score %v not explained by reasons (%v)", score, sum)
		}
	}
	top := obj(sugg[0])
	if top["name"] != "Jollof rice" {
		t.Logf("top suggestion: %v", top["name"]) // favourite usually wins; not guaranteed if other boosts apply
	}

	// Dislike the top suggestion: it disappears and a taste preference is inferred.
	topID := top["food_id"].(string)
	if r := h.do("POST", "/api/v1/recommendations/feedback", s.access, map[string]any{"food_id": topID, "signal": "dislike", "slot": "lunch"}); r.Status != 201 {
		t.Fatalf("feedback: %d %v", r.Status, r.Body)
	}
	for _, x := range list(h.do("GET", "/api/v1/recommendations/foods?slot=lunch&limit=50", s.access, nil).data()["suggestions"]) {
		if obj(x)["food_id"] == topID {
			t.Fatal("disliked food still suggested")
		}
	}
	prefs := list(h.do("GET", "/api/v1/recommendations/preferences", s.access, nil).data()["items"])
	if len(prefs) == 0 || obj(prefs[0])["direction"] != "dislikes" {
		t.Fatalf("inferred: %v", prefs)
	}
	p0 := obj(prefs[0])
	if r := h.do("PATCH", "/api/v1/recommendations/preferences", s.access, map[string]any{"dimension": p0["dimension"], "key": p0["key"], "status": "rejected"}); r.Status != 200 {
		t.Fatalf("reject: %d %v", r.Status, r.Body)
	}
	// A dislike signal does not edit the explicit disliked-foods list.
	if pr := h.do("GET", "/api/v1/preferences", s.access, nil).data(); len(list(pr["disliked_food_ids"])) != 0 {
		t.Fatalf("explicit dislikes changed: %v", pr["disliked_food_ids"])
	}
	if r := h.do("POST", "/api/v1/recommendations/feedback", s.access, map[string]any{"food_id": topID, "signal": "preferred_alternative"}); r.Status != 422 {
		t.Fatalf("alternative missing: %d", r.Status)
	}
	if r := h.do("GET", "/api/v1/recommendations/foods?slot=brunch", s.access, nil); r.Status != 422 {
		t.Fatalf("bad slot: %d", r.Status)
	}
	items := list(h.do("GET", "/api/v1/recommendations/feedback", s.access, nil).data()["items"])
	if len(items) != 1 {
		t.Fatalf("feedback list: %v", items)
	}
	// Reactions and learned preferences are in the account export.
	ex := h.do("GET", "/api/v1/me/export", s.access, nil).data()
	if len(list(ex["recommendation_feedback"])) != 1 || len(list(ex["inferred_preferences"])) == 0 || ex["feedback"] == nil {
		t.Fatalf("export: rec=%v prefs=%v", ex["recommendation_feedback"], ex["inferred_preferences"])
	}
	// Users only delete their own feedback.
	other := h.verifiedUser("recs-other@example.com")
	if r := h.do("DELETE", "/api/v1/recommendations/feedback/"+obj(items[0])["id"].(string), other.access, nil); r.Status != 404 {
		t.Fatalf("delete other's: %d", r.Status)
	}
	if r := h.do("DELETE", "/api/v1/recommendations/preferences?include_feedback=true", s.access, nil); r.Status != 204 {
		t.Fatalf("reset: %d", r.Status)
	}
	if n := len(list(h.do("GET", "/api/v1/recommendations/preferences", s.access, nil).data()["items"])); n != 0 {
		t.Fatalf("after reset: %d", n)
	}
}
