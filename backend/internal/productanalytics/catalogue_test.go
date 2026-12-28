package productanalytics

import "testing"

func TestValidateEvent(t *testing.T) {
	if _, err := ValidateEvent("paywall_viewed", map[string]any{"trigger": "ai_limit", "has_trial": true}); err != nil {
		t.Fatal(err)
	}
	if p, err := ValidateEvent("onboarding_step_completed", map[string]any{"step": 3.0}); err != nil || p["step"] != 3 {
		t.Fatalf("step: %v %v", p, err)
	}
	bad := []struct {
		name  string
		props map[string]any
	}{
		{"weight_logged", nil},                                           // unknown event
		{"meal_logged", map[string]any{"food_name": "jollof"}},           // unknown property
		{"food_searched", map[string]any{"source": "jollof rice spicy"}}, // free text (spaces)
		{"meal_logged", map[string]any{"has_results": "yes"}},            // wrong type
		{"onboarding_step_completed", map[string]any{"step": 2.5}},       // not whole
		{"onboarding_step_completed", map[string]any{"step": 99.0}},      // out of range
	}
	for _, b := range bad {
		if _, err := ValidateEvent(b.name, b.props); err == nil {
			t.Errorf("%s %v should be rejected", b.name, b.props)
		}
	}
	for k := range Properties {
		for _, banned := range []string{"weight", "allerg", "calorie", "kcal", "food", "query", "email", "name"} {
			if len(k) >= len(banned) && contains(k, banned) {
				t.Errorf("property %q looks like personal or health data", k)
			}
		}
	}
}

func contains(s, sub string) bool {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return true
		}
	}
	return false
}
