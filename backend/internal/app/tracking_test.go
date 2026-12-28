package app_test

import (
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/integrations/openai"
)

func TestHydrationWeightsAndReminders(t *testing.T) {
	h := newHarness(t)
	s := onboarded(t, h, "track@example.com")
	other := onboarded(t, h, "other@example.com")
	now := time.Now().UTC().Add(-time.Minute).Format(time.RFC3339)
	// Onboarding recorded a measurement a moment ago; date it to before this test's log entries.
	h.execFn(`UPDATE body_measurements SET recorded_at = now() - interval '30 days' WHERE source = 'onboarding'`)

	// Hydration: idempotent by client_id (201 then 200 with the same entry).
	cid := uuid.NewString()
	r1 := h.do("POST", "/api/v1/hydration/entries", s.access, map[string]any{"client_id": cid, "amount_ml": 250, "logged_at": now})
	if r1.Status != 201 {
		t.Fatalf("add water: %d %v", r1.Status, r1.Body)
	}
	r2 := h.do("POST", "/api/v1/hydration/entries", s.access, map[string]any{"client_id": cid, "amount_ml": 250, "logged_at": now})
	if r2.Status != 200 || r2.data()["id"] != r1.data()["id"] {
		t.Fatalf("replay: %d %v", r2.Status, r2.Body)
	}
	if r := h.do("POST", "/api/v1/hydration/entries", s.access, map[string]any{"client_id": uuid.NewString(), "amount_ml": 5, "logged_at": now}); r.Status != 422 {
		t.Fatalf("tiny amount: %d", r.Status)
	}
	future := time.Now().Add(time.Hour).UTC().Format(time.RFC3339)
	if r := h.do("POST", "/api/v1/hydration/entries", s.access, map[string]any{"client_id": uuid.NewString(), "amount_ml": 200, "logged_at": future}); r.Status != 422 {
		t.Fatalf("future: %d", r.Status)
	}
	h.do("POST", "/api/v1/hydration/entries", s.access, map[string]any{"client_id": uuid.NewString(), "amount_ml": 500, "logged_at": now})

	day := h.do("GET", "/api/v1/hydration/day", s.access, nil).data()
	if day["total_ml"].(float64) != 750 || len(list(day["entries"])) != 2 || day["target_ml"].(float64) < 500 {
		t.Fatalf("day: %v", day)
	}
	// Another user cannot see or delete it.
	if d := h.do("GET", "/api/v1/hydration/day", other.access, nil).data(); d["total_ml"].(float64) != 0 {
		t.Fatalf("leak: %v", d)
	}
	entryID := r1.data()["id"].(string)
	if r := h.do("DELETE", "/api/v1/hydration/entries/"+entryID, other.access, nil); r.Status != 404 {
		t.Fatalf("cross-user delete: %d", r.Status)
	}
	if r := h.do("DELETE", "/api/v1/hydration/entries/"+entryID, s.access, nil); r.Status != 204 {
		t.Fatalf("delete: %d", r.Status)
	}
	hist := h.do("GET", "/api/v1/hydration/history", s.access, nil)
	if hist.Status != 200 {
		t.Fatalf("history: %d %v", hist.Status, hist.Body)
	}
	pts := list(hist.Body["data"])
	if len(pts) != 7 || obj(pts[len(pts)-1])["total_ml"].(float64) != 500 {
		t.Fatalf("history points: %v", pts)
	}
	if r := h.do("GET", "/api/v1/hydration/history?from=2020-01-01&to=2026-01-01", s.access, nil); r.Status != 422 {
		t.Fatalf("long range: %d", r.Status)
	}
	rec := h.do("GET", "/api/v1/hydration/recommendation", s.access, nil)
	if rec.Status != 200 || rec.data()["recommended_ml"] == nil {
		t.Fatalf("recommendation: %d %v", rec.Status, rec.Body)
	}
	if r := h.do("PUT", "/api/v1/hydration/target", s.access, map[string]any{"target_ml": 2600}); r.Status != 200 || r.data()["target_ml"].(float64) != 2600 {
		t.Fatalf("target: %d %v", r.Status, r.Body)
	}
	if r := h.do("PUT", "/api/v1/hydration/target", s.access, map[string]any{"target_ml": 100}); r.Status != 422 {
		t.Fatalf("bad target: %d", r.Status)
	}
	if d := h.do("GET", "/api/v1/hydration/day", s.access, nil).data(); d["target_ml"].(float64) != 2600 {
		t.Fatalf("target not applied: %v", d)
	}

	// Weights: newest entry updates the profile; a back-filled one does not.
	wid := uuid.NewString()
	w1 := h.do("POST", "/api/v1/progress/weights", s.access, map[string]any{"client_id": wid, "weight_kg": 65.44, "recorded_at": now, "note": "  after gym "})
	if w1.Status != 201 || w1.data()["weight_kg"].(float64) != 65.4 || w1.data()["note"] != "after gym" {
		t.Fatalf("weight: %d %v", w1.Status, w1.Body)
	}
	if r := h.do("POST", "/api/v1/progress/weights", s.access, map[string]any{"client_id": wid, "weight_kg": 65.44, "recorded_at": now}); r.Status != 200 {
		t.Fatalf("weight replay: %d", r.Status)
	}
	old := time.Now().AddDate(0, 0, -5).UTC().Format(time.RFC3339)
	if r := h.do("POST", "/api/v1/progress/weights", s.access, map[string]any{"client_id": uuid.NewString(), "weight_kg": 64.2, "recorded_at": old}); r.Status != 201 {
		t.Fatalf("backfill: %d %v", r.Status, r.Body)
	}
	if r := h.do("POST", "/api/v1/progress/weights", s.access, map[string]any{"client_id": uuid.NewString(), "weight_kg": 900, "recorded_at": now}); r.Status != 422 {
		t.Fatalf("absurd weight: %d", r.Status)
	}
	prof := h.do("GET", "/api/v1/profile", s.access, nil).data()
	if prof["weight_kg"].(float64) != 65.4 {
		t.Fatalf("profile weight: %v", prof["weight_kg"])
	}
	ws := list(h.do("GET", "/api/v1/progress/weights", s.access, nil).Body["data"])
	// Two logged entries plus the onboarding measurement: history is kept, never overwritten.
	if len(ws) != 3 {
		t.Fatalf("weights: %v", ws)
	}
	if r := h.do("DELETE", "/api/v1/progress/weights/"+w1.data()["id"].(string), other.access, nil); r.Status != 404 {
		t.Fatalf("cross-user weight delete: %d", r.Status)
	}

	// Summary with an active plan and one completed meal.
	gen := h.do("POST", "/api/v1/meal-plans/generate", s.access, map[string]any{"period": "weekly", "start_date": lagosToday().Format(time.DateOnly), "use_ai": false, "confirmed": true})
	if gen.Status != 201 {
		t.Fatalf("generate: %d %v", gen.Status, gen.Body)
	}
	planID := gen.data()["id"].(string)
	for _, m := range allMeals(gen.data()) {
		if r := h.do("POST", "/api/v1/meal-plans/"+planID+"/meals/"+m["id"].(string)+"/review", s.access, map[string]any{"decision": "accept"}); r.Status != 200 {
			t.Fatalf("accept: %v", r.Body)
		}
	}
	if r := h.do("POST", "/api/v1/meal-plans/"+planID+"/activate", s.access, nil); r.Status != 200 {
		t.Fatalf("activate: %d %v", r.Status, r.Body)
	}
	meal := allMeals(gen.data())[0]
	if r := h.do("POST", "/api/v1/meals/"+meal["id"].(string)+"/complete", s.access, map[string]any{"client_id": uuid.NewString(), "occurred_at": now}); r.Status != 200 {
		t.Fatalf("complete: %d %v", r.Status, r.Body)
	}
	sum := h.do("GET", "/api/v1/progress/summary?period=week", s.access, nil)
	if sum.Status != 200 {
		t.Fatalf("summary: %d %v", sum.Status, sum.Body)
	}
	sd := sum.data()
	adh, wt := obj(sd["adherence"]), obj(sd["weight"])
	if adh["completed"].(float64) != 1 || adh["planned"].(float64) < 3 || len(list(sd["days"])) != 7 {
		t.Fatalf("adherence: %v", sd)
	}
	// The start is the last measurement before the week: the onboarding weight (64 kg, 30 days ago).
	if wt["start_kg"].(float64) != 64 || wt["current_kg"].(float64) != 65.4 || wt["change_kg"].(float64) != 1.4 || wt["target_kg"].(float64) != 72 {
		t.Fatalf("weight summary: %v", wt)
	}
	if r := h.do("GET", "/api/v1/progress/summary?period=year", s.access, nil); r.Status != 422 {
		t.Fatalf("bad period: %d", r.Status)
	}
	// AI insights are clearly unavailable without a model.
	if r := h.do("POST", "/api/v1/progress/insights", s.access, map[string]any{"period": "week"}); r.Status != 503 || r.errCode() != "AI_NOT_CONFIGURED" {
		t.Fatalf("insights without AI: %d %v", r.Status, r.Body)
	}

	// Reminder settings: defaults, validation, persistence.
	rs := h.do("GET", "/api/v1/reminders/settings", s.access, nil).data()
	if rs["meal_reminders_enabled"] != true || obj(rs["voice"])["enabled"] != false || rs["updated_at"] != nil {
		t.Fatalf("defaults: %v", rs)
	}
	rs["lead_minutes"] = 15
	obj(rs["voice"])["enabled"] = true
	delete(rs, "updated_at")
	if r := h.do("PUT", "/api/v1/reminders/settings", s.access, rs); r.Status != 200 || r.data()["updated_at"] == nil {
		t.Fatalf("put reminders: %d %v", r.Status, r.Body)
	}
	got := h.do("GET", "/api/v1/reminders/settings", s.access, nil).data()
	if got["lead_minutes"].(float64) != 15 || obj(got["voice"])["enabled"] != true {
		t.Fatalf("persisted: %v", got)
	}
	rs["snooze_minutes"] = 1
	if r := h.do("PUT", "/api/v1/reminders/settings", s.access, rs); r.Status != 422 {
		t.Fatalf("bad snooze: %d", r.Status)
	}
	if o := h.do("GET", "/api/v1/reminders/settings", other.access, nil).data(); o["lead_minutes"].(float64) != 10 {
		t.Fatalf("other user's settings changed: %v", o)
	}

	// Devices.
	dev := map[string]any{"push_token": "ExponentPushToken[abc123xyz]", "platform": "android", "timezone": "Africa/Lagos"}
	if r := h.do("POST", "/api/v1/devices", s.access, dev); r.Status != 204 {
		t.Fatalf("device: %d %v", r.Status, r.Body)
	}
	if r := h.do("POST", "/api/v1/devices", s.access, map[string]any{"push_token": "x", "platform": "web", "timezone": "Mars/Base"}); r.Status != 422 {
		t.Fatalf("bad device: %d", r.Status)
	}
	if r := h.do("DELETE", "/api/v1/devices/ExponentPushToken[abc123xyz]", s.access, nil); r.Status != 204 {
		t.Fatalf("unregister: %d", r.Status)
	}
}

func TestProgressInsightsWithModel(t *testing.T) {
	llm := &scriptLLM{}
	h := newAIHarness(t, llm)
	s := onboarded(t, h, "insight@example.com")
	r := h.do("POST", "/api/v1/progress/insights", s.access, map[string]any{"period": "week"})
	if r.Status != 403 || r.errCode() != "PREMIUM_REQUIRED" {
		t.Fatalf("free insights: %d %v", r.Status, r.Body)
	}
	h.grantTier(s.userID, "plus", time.Hour)
	llm.push(func(req openai.Request) (openai.Response, error) {
		if req.ForceTool != "report_insights" || len(req.Messages) != 2 {
			t.Errorf("unexpected request: %+v", req)
		}
		return call("report_insights", func(openai.Request) any {
			return map[string]any{"summary": "You logged water on most days.", "observations": []string{"Water intake was steady.", "  "}}
		})(req)
	})
	r = h.do("POST", "/api/v1/progress/insights", s.access, map[string]any{"period": "week"})
	if r.Status != 200 {
		t.Fatalf("insights: %d %v", r.Status, r.Body)
	}
	d := r.data()
	if d["summary"] != "You logged water on most days." || len(list(d["observations"])) != 1 || d["disclaimer"] == "" {
		t.Fatalf("insight body: %v", d)
	}
	llm.push(say("no tool call"))
	if r := h.do("POST", "/api/v1/progress/insights", s.access, map[string]any{"period": "week"}); r.Status != 502 || r.errCode() != "AI_OUTPUT_INVALID" {
		t.Fatalf("invalid output: %d %v", r.Status, r.Body)
	}
}
