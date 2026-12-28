package app_test

import (
	"fmt"
	"testing"
	"time"
)

func TestFeatureFlagsAndExperiments(t *testing.T) {
	h := newHarness(t)
	a := h.verifiedUser("flags-admin@example.com")
	h.execFn(`UPDATE users SET role = 'admin' WHERE id = $1`, a.userID)
	u := h.verifiedUser("flags-user@example.com")

	// Admin only.
	if r := h.do("POST", "/api/v1/admin/flags", u.access, map[string]any{"key": "new_home"}); r.Status != 403 {
		t.Fatalf("non-admin create: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/admin/flags", a.access, map[string]any{"key": "Bad Key"}); r.Status != 422 {
		t.Fatalf("bad key: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/admin/flags", a.access, map[string]any{"key": "new_home", "description": "New home screen",
		"enabled": true, "rollout_percentage": 0, "allow_user_ids": []string{u.userID}}); r.Status != 201 {
		t.Fatalf("create flag: %d %v", r.Status, r.Body)
	}
	h.do("POST", "/api/v1/admin/flags", a.access, map[string]any{"key": "premium_only", "enabled": true, "rollout_percentage": 100, "tiers": []string{"premium"}})
	h.do("POST", "/api/v1/admin/flags", a.access, map[string]any{"key": "ghana_only", "enabled": true, "rollout_percentage": 100, "countries": []string{"gh"}})

	flags := obj(h.do("GET", "/api/v1/flags", u.access, nil).data()["flags"])
	if flags["new_home"] != true || flags["premium_only"] != false || flags["ghana_only"] != false {
		t.Fatalf("flags: %v", flags)
	}
	h.grantTier(u.userID, "premium", time.Hour)
	if f := obj(h.do("GET", "/api/v1/flags", u.access, nil).data()["flags"]); f["premium_only"] != true {
		t.Fatalf("premium targeting: %v", f)
	}
	// Kill switch = rollback.
	if r := h.do("PATCH", "/api/v1/admin/flags/new_home", a.access, map[string]any{"enabled": false}); r.Status != 200 {
		t.Fatalf("disable: %d %v", r.Status, r.Body)
	}
	if f := obj(h.do("GET", "/api/v1/flags", u.access, nil).data()["flags"]); f["new_home"] != false {
		t.Fatalf("kill switch: %v", f)
	}
	if n := len(list(h.do("GET", "/api/v1/admin/flags/new_home/audit", a.access, nil).data()["entries"])); n != 2 {
		t.Fatalf("flag audit entries: %d", n)
	}

	// Experiment lifecycle.
	exp := map[string]any{"key": "paywall_copy", "name": "Paywall copy", "hypothesis": "Clearer benefits raise trials",
		"variants":       []map[string]any{{"key": "control", "weight": 50}, {"key": "benefits", "weight": 50}},
		"primary_metric": "trial_started", "guardrail_metrics": []string{"paywall_dismissed"}}
	bad := map[string]any{"key": "x_bad", "name": "Bad", "primary_metric": "m",
		"variants": []map[string]any{{"key": "a", "weight": 50}, {"key": "b", "weight": 40}}}
	if r := h.do("POST", "/api/v1/admin/experiments", a.access, bad); r.Status != 422 {
		t.Fatalf("bad experiment: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/admin/experiments", a.access, exp); r.Status != 201 || r.data()["status"] != "draft" {
		t.Fatalf("create experiment: %d %v", r.Status, r.Body)
	}
	if _, ok := obj(h.do("GET", "/api/v1/flags", u.access, nil).data()["experiments"])["paywall_copy"]; ok {
		t.Fatal("draft experiments are not served")
	}
	if r := h.do("POST", "/api/v1/experiments/paywall_copy/exposures", u.access, nil); r.Status != 404 {
		t.Fatalf("draft exposure: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/admin/experiments/paywall_copy/start", a.access, nil); r.Status != 200 || r.data()["status"] != "running" {
		t.Fatalf("start: %d %v", r.Status, r.Body)
	}
	if r := h.do("PATCH", "/api/v1/admin/experiments/paywall_copy", a.access, map[string]any{"allocation_percentage": 10}); r.Status != 409 {
		t.Fatalf("structural edit while running: %d", r.Status)
	}

	// Enrol several users; assignment is stable across calls.

	var first session
	for i := 0; i < 6; i++ {
		s := h.verifiedUser(fmt.Sprintf("exp%d@example.com", i))
		as := obj(obj(h.do("GET", "/api/v1/flags", s.access, nil).data()["experiments"])["paywall_copy"])
		again := obj(obj(h.do("GET", "/api/v1/flags", s.access, nil).data()["experiments"])["paywall_copy"])
		if as["enrolled"] != true || as["variant"] != again["variant"] {
			t.Fatalf("assignment: %v then %v", as, again)
		}
		if i == 0 {
			first = s
		}
		if r := h.do("POST", "/api/v1/experiments/paywall_copy/exposures", s.access, nil); r.Status != 200 || r.data()["recorded"] != true {
			t.Fatalf("exposure: %d %v", r.Status, r.Body)
		}
	}
	conv := map[string]any{"metric": "trial_started", "idempotency_key": "k1"}
	if r := h.do("POST", "/api/v1/experiments/paywall_copy/conversions", first.access, conv); r.Status != 200 || r.data()["recorded"] != true {
		t.Fatalf("conversion: %d %v", r.Status, r.Body)
	}
	if r := h.do("POST", "/api/v1/experiments/paywall_copy/conversions", first.access, conv); r.data()["recorded"] != false {
		t.Fatalf("duplicate conversion should not record: %v", r.Body)
	}
	if r := h.do("POST", "/api/v1/experiments/paywall_copy/conversions", first.access, map[string]any{"metric": "weight_lost", "idempotency_key": "k2"}); r.Status != 422 {
		t.Fatalf("undeclared metric: %d", r.Status)
	}

	res := h.do("GET", "/api/v1/admin/experiments/paywall_copy/results", a.access, nil).data()
	totalAssigned, conversions := 0.0, 0.0
	for _, v := range list(res["variants"]) {
		vr := obj(v)
		totalAssigned += vr["assigned"].(float64)
		if m, ok := obj(vr["metrics"])["trial_started"]; ok {
			conversions += obj(m)["converted_users"].(float64)
		}
	}
	if totalAssigned != 6 || conversions != 1 {
		t.Fatalf("results: %v", res)
	}

	// Pause: no new enrolment, existing users keep their variant.
	h.do("POST", "/api/v1/admin/experiments/paywall_copy/pause", a.access, nil)
	late := h.verifiedUser("late@example.com")
	if as := obj(obj(h.do("GET", "/api/v1/flags", late.access, nil).data()["experiments"])["paywall_copy"]); as["enrolled"] != false || as["variant"] != "control" {
		t.Fatalf("paused enrolment: %v", as)
	}
	// Rollback: everyone sees control.
	if r := h.do("POST", "/api/v1/admin/experiments/paywall_copy/rollback", a.access, nil); r.Status != 200 || r.data()["status"] != "rolled_back" {
		t.Fatalf("rollback: %d %v", r.Status, r.Body)
	}
	if as := obj(obj(h.do("GET", "/api/v1/flags", first.access, nil).data()["experiments"])["paywall_copy"]); as["variant"] != "control" {
		t.Fatalf("after rollback: %v", as)
	}
	if r := h.do("POST", "/api/v1/admin/experiments/paywall_copy/start", a.access, nil); r.Status != 409 {
		t.Fatalf("restart rolled back: %d", r.Status)
	}
	if n := len(list(h.do("GET", "/api/v1/admin/experiments/paywall_copy/audit", a.access, nil).data()["entries"])); n != 4 {
		t.Fatalf("experiment audit: %d", n)
	}
}
