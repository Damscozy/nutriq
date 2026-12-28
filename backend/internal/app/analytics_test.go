package app_test

import (
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

func ev(name string, at time.Time, props map[string]any) map[string]any {
	if props == nil {
		props = map[string]any{}
	}
	return map[string]any{"id": uuid.NewString(), "name": name, "occurred_at": at.UTC().Format(time.RFC3339), "platform": "ios",
		"app_version": "1.0.0", "properties": props}
}

func TestProductAnalyticsIngestionAndReports(t *testing.T) {
	h := newHarness(t)
	now := time.Now().UTC()
	s := h.signup("analytics@example.com") // unverified users can send onboarding events

	dup := ev("onboarding_started", now.Add(-time.Hour), nil)
	r := h.do("POST", "/api/v1/analytics/events", s.access, map[string]any{"events": []any{
		dup, dup,
		ev("onboarding_step_completed", now.Add(-50*time.Minute), map[string]any{"step": 1}),
		ev("meal_logged", now, map[string]any{"food_name": "jollof"}), // not allowed
		ev("weight_logged", now, nil),                                 // unknown
		ev("food_searched", now, map[string]any{"source": "jollof rice"}),
	}})
	if r.Status != 202 {
		t.Fatalf("ingest: %d %v", r.Status, r.Body)
	}
	d := r.data()
	if d["accepted"] != 2.0 || d["duplicates"] != 1.0 || len(list(d["rejected"])) != 3 {
		t.Fatalf("ingest result: %v", d)
	}
	// Events are stored against a pseudonymous subject, never the user id.
	if n := h.countRows(`SELECT count(*) FROM analytics_events e JOIN analytics_subjects s USING (subject_id) WHERE s.user_id = $1 AND e.tier = 'free'`, s.userID); n != 2 {
		t.Fatalf("stored events: %d", n)
	}
	if r := h.do("POST", "/api/v1/analytics/events", s.access, map[string]any{"events": []any{}}); r.Status != 422 {
		t.Fatalf("empty batch: %d", r.Status)
	}

	// A funnel and DAU need several users.
	for i := 0; i < 6; i++ {
		u := h.signup(fmt.Sprintf("an%d@example.com", i))
		evs := []any{ev("paywall_viewed", now.Add(-2*time.Hour), map[string]any{"trigger": "ai_limit"})}
		if i < 3 {
			evs = append(evs, ev("purchase_started", now.Add(-time.Hour), map[string]any{"plan_code": "plus_monthly"}))
		}
		if i < 1 {
			evs = append(evs, ev("purchase_completed", now.Add(-30*time.Minute), nil))
		}
		h.do("POST", "/api/v1/analytics/events", u.access, map[string]any{"events": evs})
	}

	// Opt-out deletes collected events and stops collection.
	if r := h.do("PUT", "/api/v1/analytics/consent", s.access, map[string]any{"enabled": false}); r.Status != 200 || r.data()["enabled"] != false {
		t.Fatalf("opt out: %d %v", r.Status, r.Body)
	}
	if n := h.countRows(`SELECT count(*) FROM analytics_events e JOIN analytics_subjects s USING (subject_id) WHERE s.user_id = $1`, s.userID); n != 0 {
		t.Fatalf("events after opt-out: %d", n)
	}
	if r := h.do("POST", "/api/v1/analytics/events", s.access, map[string]any{"events": []any{ev("app_opened", now, nil)}}); r.data()["opted_out"] != true || r.data()["accepted"] != 0.0 {
		t.Fatalf("ingest after opt-out: %v", r.Body)
	}

	// Reports: admin or analyst only.
	a := h.verifiedUser("analyst@example.com")
	if r := h.do("GET", "/api/v1/admin/analytics/overview", a.access, nil); r.Status != 403 {
		t.Fatalf("plain user: %d", r.Status)
	}
	h.execFn(`UPDATE users SET role = 'analyst' WHERE id = $1`, a.userID)
	ov := h.do("GET", "/api/v1/admin/analytics/overview", a.access, nil)
	if ov.Status != 200 {
		t.Fatalf("overview: %d %v", ov.Status, ov.Body)
	}
	o := ov.data()
	dau := list(o["dau"])
	if len(dau) != 30 || obj(dau[29])["value"].(float64) < 6 || o["mau"].(float64) < 6 || o["signups"].(float64) < 7 {
		t.Fatalf("overview numbers: dau=%v mau=%v signups=%v", dau[29], o["mau"], o["signups"])
	}
	for _, c := range list(o["active_by_country"]) {
		if cv := obj(c); cv["country_code"] == "NG" && (cv["suppressed"] != false || cv["users"].(float64) < 6) {
			t.Fatalf("country: %v", cv)
		}
	}

	f := h.do("GET", "/api/v1/admin/analytics/funnel?steps=paywall_viewed,purchase_started,purchase_completed", a.access, nil)
	steps := list(f.data()["steps"])
	if f.Status != 200 || len(steps) != 3 || obj(steps[0])["users"] != 6.0 || obj(steps[1])["users"] != 3.0 || obj(steps[2])["users"] != 1.0 {
		t.Fatalf("funnel: %d %v", f.Status, f.Body)
	}
	if r := h.do("GET", "/api/v1/admin/analytics/funnel?steps=paywall_viewed,weight_logged", a.access, nil); r.Status != 422 {
		t.Fatalf("bad funnel: %d", r.Status)
	}
	ret := list(h.do("GET", "/api/v1/admin/analytics/retention?weeks=4", a.access, nil).data()["cohorts"])
	if len(ret) != 1 || obj(ret[0])["size"].(float64) < 6 {
		t.Fatalf("retention: %v", ret)
	}
	evc := list(h.do("GET", "/api/v1/admin/analytics/events", a.access, nil).data()["events"])
	if len(evc) == 0 || obj(evc[0])["event"] != "paywall_viewed" {
		t.Fatalf("event counts: %v", evc)
	}
	csv := h.raw("GET", "/api/v1/admin/analytics/export.csv?from="+now.AddDate(0, 0, -1).Format("2006-01-02"), a.access)
	if !strings.HasPrefix(csv, "day,daily_active_users,paid_starts,churned\n") || strings.Count(csv, "\n") != 3 {
		t.Fatalf("csv: %q", csv)
	}
	if r := h.do("GET", "/api/v1/admin/analytics/overview?from=2026-01-10&to=2026-01-01", a.access, nil); r.Status != 422 {
		t.Fatalf("bad range: %d", r.Status)
	}

	// Deleting the account deletes the subject and every event.
	u := h.signup("leaver@example.com")
	h.do("POST", "/api/v1/analytics/events", u.access, map[string]any{"events": []any{ev("app_opened", now, nil)}})
	h.execFn(`DELETE FROM users WHERE id = $1`, u.userID)
	if n := h.countRows(`SELECT count(*) FROM analytics_subjects WHERE user_id = $1`, u.userID); n != 0 {
		t.Fatalf("subject kept after delete: %d", n)
	}
}

func (h *harness) raw(method, path, token string) string {
	h.t.Helper()
	req, _ := http.NewRequest(method, h.srv.URL+path, nil)
	req.Header.Set("Authorization", "Bearer "+token)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		h.t.Fatalf("%s %s: %v", method, path, err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return string(b)
}
