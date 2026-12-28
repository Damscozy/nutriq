package app_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/app"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/health"
	"github.com/nutriq/backend/internal/revenuecat"
)

func item(d map[string]any, group, name string) map[string]any {
	for _, x := range list(d[group]) {
		if obj(x)["name"] == name {
			return obj(x)
		}
	}
	return nil
}

func TestLiveHealth(t *testing.T) {
	store := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusBadGateway) }))
	t.Cleanup(store.Close)
	h := newHarnessWith(t, func(d *app.Deps) {
		d.Health = health.New()
		c := revenuecat.New(store.URL, uuid.NewString(), "proj")
		d.Health.Client(health.Prices, c.HTTP)
		d.Prices = c
	})
	boss := h.verifiedUser("boss@example.com")
	const path = "/api/v1/admin/health"
	if r := h.do("GET", path, boss.access, nil); r.Status != 403 {
		t.Fatalf("a customer read it: %d", r.Status)
	}
	h.execFn(`UPDATE users SET role = 'admin' WHERE id = $1`, boss.userID)
	for _, bad := range []string{"0", "x", "99999"} {
		if r := h.do("GET", path+"?minutes="+bad, boss.access, nil); r.Status != 422 {
			t.Fatalf("minutes=%s: %d", bad, r.Status)
		}
	}

	food := uuid.NewString()
	h.do("GET", "/api/v1/foods/"+food, boss.access, nil)                   // 404 from a real endpoint
	h.do("GET", "/api/v1/nowhere/"+food, boss.access, nil)                 // no such endpoint
	h.do("GET", "/api/v1/admin/prices?store=test_store", boss.access, nil) // needs RevenueCat
	h.execFn(`ALTER TABLE hydration_entries RENAME TO hydration_away`)
	broken := h.do("GET", "/api/v1/hydration/day", boss.access, nil)
	h.execFn(`ALTER TABLE hydration_away RENAME TO hydration_entries`)
	if broken.Status != 500 {
		t.Fatalf("expected a broken endpoint: %d %v", broken.Status, broken.Body)
	}

	r := h.do("GET", path, boss.access, nil)
	if r.Status != 200 {
		t.Fatalf("health: %d %v", r.Status, r.Body)
	}
	d := r.data()
	first := obj(list(d["endpoints"])[0])
	if first["state"] != "failing" || item(d, "endpoints", "GET /api/v1/hydration/day")["failures"] != 1.0 {
		t.Fatalf("the failing endpoint should lead: %v", d["endpoints"])
	}
	if i := item(d, "endpoints", "GET /api/v1/foods/{id}"); i["state"] != "working" || i["refused"] != 1.0 {
		t.Fatalf("a 404 is not a failure: %v", i)
	}
	if i := item(d, "providers", "revenuecat_prices"); i["state"] != "failing" || i["last_ok_at"] != nil {
		t.Fatalf("RevenueCat: %v", i)
	}
	if i := item(d, "providers", "database"); i["state"] != "working" {
		t.Fatalf("database: %v", i)
	}
	if i := item(d, "providers", "openai"); i["state"] != "not_set_up" {
		t.Fatalf("openai: %v", i)
	}
	all, _ := json.Marshal(d)
	for _, secret := range []string{food, "nowhere", boss.userID, "boss@", "admin/health", store.URL} {
		if strings.Contains(string(all), secret) {
			t.Errorf("the report shows %q", secret)
		}
	}
	found := false
	for _, f := range list(d["failures"]) {
		if x := obj(f); x["name"] == "GET /api/v1/hydration/day" {
			found = x["reason"] == "INTERNAL" && x["request_id"] != nil
		}
	}
	if !found {
		t.Fatalf("failures: %v", d["failures"])
	}

	// It recovers, and old counts are deleted.
	h.do("GET", "/api/v1/hydration/day", boss.access, nil)
	d = h.do("GET", path, boss.access, nil).data()
	if i := item(d, "endpoints", "GET /api/v1/hydration/day"); i["state"] != "unsteady" || i["calls"] != 2.0 {
		t.Fatalf("after recovery: %v", i)
	}
	h.execFn(`UPDATE health_minutes SET minute = minute - interval '31 days'`)
	h.execFn(`UPDATE health_failures SET at = at - interval '31 days'`)
	if err := health.Purge(db.New(h.pool))(context.Background()); err != nil {
		t.Fatal(err)
	}
	if n := h.countRows(`SELECT (SELECT count(*) FROM health_failures) + (SELECT count(*) FROM health_minutes)`); n != 0 {
		t.Fatalf("left after the purge: %d", n)
	}
}

func TestScreensReport(t *testing.T) {
	h := newHarness(t)
	now := time.Now().UTC()
	send := func(s session, evs ...any) {
		t.Helper()
		if r := h.do("POST", "/api/v1/analytics/events", s.access, map[string]any{"events": evs}); r.data()["accepted"] != float64(len(evs)) {
			t.Fatalf("ingest: %v", r.Body)
		}
	}
	view := func(ago time.Duration, screen string) any {
		return ev("screen_viewed", now.Add(-ago), map[string]any{"screen": screen})
	}
	step := func(n int) any {
		return ev("screen_viewed", now.Add(-26*time.Hour), map[string]any{"screen": "onboarding", "step": n})
	}
	a, b, c, d := h.verifiedUser("a@example.com"), h.verifiedUser("b@example.com"), h.verifiedUser("c@example.com"), h.signup("d@example.com")
	// a: a finished visit that ended on foods (left and came back to it once), and a visit going on now on plan.
	send(a, view(300*time.Minute, "home"), view(299*time.Minute, "foods"), ev("app_left", now.Add(-298*time.Minute), nil), view(297*time.Minute, "foods"),
		ev("app_left", now.Add(-296*time.Minute), nil), view(time.Minute, "home"), view(30*time.Second, "plan"))
	// b: ended on home, and has left the app just now.
	send(b, view(200*time.Minute, "home"), view(2*time.Minute, "home"), ev("app_left", now.Add(-time.Minute), nil))
	send(c, step(1), step(2), step(3))
	send(d, step(1), step(9), ev("onboarding_completed", now.Add(-25*time.Hour), nil))

	h.execFn(`UPDATE users SET role = 'analyst' WHERE id = $1`, a.userID)
	from := now.AddDate(0, 0, -3).Format("2006-01-02")
	r := h.do("GET", "/api/v1/admin/analytics/screens?from="+from, a.access, nil)
	if r.Status != 200 {
		t.Fatalf("screens: %d %v", r.Status, r.Body)
	}
	o := r.data()
	if open := list(o["now"]); len(open) != 1 || obj(open[0])["screen"] != "plan" || obj(open[0])["people"] != 1.0 {
		t.Fatalf("now: %v", open)
	}
	want := map[string][4]float64{"home": {2, 4, 2, 1}, "foods": {1, 1, 1, 1}, "plan": {1, 1, 0, 0}}
	for _, x := range list(o["screens"]) {
		s := obj(x)
		if w, ok := want[s["screen"].(string)]; ok && (s["people"] != w[0] || s["views"] != w[1] || s["visits"] != w[2] || s["exits"] != w[3]) {
			t.Errorf("%s: %v, want %v", s["screen"], s, w)
		}
	}
	steps := list(o["onboarding"])
	if len(steps) != 9 || obj(steps[0])["people"] != 2.0 || obj(steps[2])["people"] != 2.0 || obj(steps[3])["people"] != 1.0 || o["onboarding_finished"] != 1.0 {
		t.Fatalf("onboarding: %v %v", steps, o["onboarding_finished"])
	}
	if acc := obj(o["accounts"]); acc["created"] != 4.0 || acc["verified"] != 3.0 || acc["planned"] != 0.0 {
		t.Fatalf("accounts: %v", acc)
	}
	if r := h.do("GET", "/api/v1/admin/analytics/screens", b.access, nil); r.Status != 403 {
		t.Fatalf("a customer read it: %d", r.Status)
	}
}
