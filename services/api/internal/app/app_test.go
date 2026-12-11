package app_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/nutriq/backend/internal/app"
	"github.com/nutriq/backend/internal/config"
	"github.com/nutriq/backend/internal/notifications/mailer"
	"github.com/nutriq/backend/internal/platform/ratelimit"
	"github.com/nutriq/backend/internal/testutil"
)

type harness struct {
	t      *testing.T
	srv    *httptest.Server
	mail   *mailer.Recorder
	app    *app.App
	execFn func(sql string, args ...any)
}

func newHarness(t *testing.T) *harness {
	pool := testutil.DB(t)
	rec := &mailer.Recorder{}
	cfg := config.Config{Env: "test", JWTSecret: []byte(strings.Repeat("k", 32)), AccessTokenTTL: 15 * time.Minute,
		RefreshTokenTTL: 24 * time.Hour, BcryptCost: 4, MailDriver: "log"}
	a := app.New(app.Deps{Config: cfg, Pool: pool, Limiter: ratelimit.NewMemory(), Mailer: rec})
	h := &harness{t: t, srv: newServer(t, a), mail: rec, app: a}
	h.execFn = func(sql string, args ...any) {
		if _, err := pool.Exec(context.Background(), sql, args...); err != nil {
			t.Fatalf("exec: %v", err)
		}
	}
	return h
}

func newServer(t *testing.T, a *app.App) *httptest.Server {
	srv := httptest.NewServer(a.Router)
	t.Cleanup(srv.Close)
	return srv
}

type resp struct {
	Status int
	Header http.Header
	Body   map[string]any
}

func (r resp) data() map[string]any { m, _ := r.Body["data"].(map[string]any); return m }
func (r resp) errCode() string {
	e, _ := r.Body["error"].(map[string]any)
	s, _ := e["code"].(string)
	return s
}

func (h *harness) do(method, path, token string, body any) resp {
	h.t.Helper()
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, h.srv.URL+path, rd)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		h.t.Fatalf("%s %s: %v", method, path, err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	out := resp{Status: res.StatusCode, Header: res.Header}
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &out.Body)
	}
	return out
}

var codeRe = regexp.MustCompile(`\b(\d{6})\b`)

func (h *harness) lastCode() string {
	h.t.Helper()
	if len(h.mail.Sent) == 0 {
		h.t.Fatal("no email sent")
	}
	m := codeRe.FindStringSubmatch(h.mail.Sent[len(h.mail.Sent)-1].Body)
	if m == nil {
		h.t.Fatal("no code in email")
	}
	return m[1]
}

type session struct{ access, refresh, userID string }

func (h *harness) signup(email string) session {
	h.t.Helper()
	r := h.do("POST", "/api/v1/auth/signup", "", map[string]any{"email": email, "password": "password1", "first_name": "Ada"})
	if r.Status != 201 {
		h.t.Fatalf("signup status %d %v", r.Status, r.Body)
	}
	tok := r.data()["tokens"].(map[string]any)
	return session{access: tok["access_token"].(string), refresh: tok["refresh_token"].(string), userID: r.data()["user"].(map[string]any)["id"].(string)}
}

func (h *harness) verifiedUser(email string) session {
	s := h.signup(email)
	if r := h.do("POST", "/api/v1/auth/verify-email", s.access, map[string]any{"code": h.lastCode()}); r.Status != 200 {
		h.t.Fatalf("verify: %d %v", r.Status, r.Body)
	}
	return s
}

func TestAuthFlow(t *testing.T) {
	h := newHarness(t)

	// Validation
	r := h.do("POST", "/api/v1/auth/signup", "", map[string]any{"email": "bad", "password": "short", "first_name": ""})
	if r.Status != 422 || r.errCode() != "VALIDATION_FAILED" {
		t.Fatalf("expected 422, got %d %v", r.Status, r.Body)
	}
	if r.Header.Get("X-Request-ID") == "" {
		t.Fatal("missing X-Request-ID")
	}

	s := h.signup("Ada@Example.com")
	if r := h.do("POST", "/api/v1/auth/signup", "", map[string]any{"email": "ada@example.com", "password": "password1", "first_name": "A"}); r.errCode() != "EMAIL_TAKEN" {
		t.Fatalf("duplicate email: %v", r.Body)
	}

	// Unverified users cannot reach gated endpoints but can use /me.
	if r := h.do("GET", "/api/v1/subscription", s.access, nil); r.Status != 403 || r.errCode() != "EMAIL_NOT_VERIFIED" {
		t.Fatalf("expected EMAIL_NOT_VERIFIED, got %d %v", r.Status, r.Body)
	}
	if r := h.do("GET", "/api/v1/me", s.access, nil); r.Status != 200 || r.data()["email_verified"] != false {
		t.Fatalf("me: %v", r.Body)
	}

	// Wrong code, then the right one.
	code := h.lastCode()
	wrong := "000000"
	if code == wrong {
		wrong = "111111"
	}
	if r := h.do("POST", "/api/v1/auth/verify-email", s.access, map[string]any{"code": wrong}); r.Status != 422 {
		t.Fatalf("wrong code accepted: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/auth/verify-email", s.access, map[string]any{"code": code}); r.Status != 200 || r.data()["email_verified"] != true {
		t.Fatalf("verify: %d %v", r.Status, r.Body)
	}
	if r := h.do("GET", "/api/v1/subscription", s.access, nil); r.Status != 200 || r.data()["tier"] != "free" {
		t.Fatalf("subscription: %d %v", r.Status, r.Body)
	}

	// Login
	if r := h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "ada@example.com", "password": "wrongpass1"}); r.errCode() != "INVALID_CREDENTIALS" {
		t.Fatalf("bad login: %v", r.Body)
	}
	if r := h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "nobody@example.com", "password": "wrongpass1"}); r.errCode() != "INVALID_CREDENTIALS" {
		t.Fatalf("unknown login: %v", r.Body)
	}
	if r := h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "ADA@example.com", "password": "password1"}); r.Status != 200 {
		t.Fatalf("login: %v", r.Body)
	}

	// Refresh rotation and reuse detection.
	r1 := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": s.refresh})
	if r1.Status != 200 {
		t.Fatalf("refresh: %v", r1.Body)
	}
	newRefresh := r1.data()["refresh_token"].(string)
	if newRefresh == s.refresh {
		t.Fatal("refresh token not rotated")
	}
	if r := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": s.refresh}); r.Status != 401 {
		t.Fatalf("reuse should fail: %d", r.Status)
	}
	// Reuse revoked the whole family, so the newest token is dead too.
	if r := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": newRefresh}); r.Status != 401 {
		t.Fatalf("family should be revoked: %d", r.Status)
	}

	// Invalid / missing bearer
	if r := h.do("GET", "/api/v1/me", "garbage", nil); r.Status != 401 || r.errCode() != "UNAUTHENTICATED" {
		t.Fatalf("garbage token: %v", r.Body)
	}

	// Logout revokes the session.
	l := h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "ada@example.com", "password": "password1"})
	lt := l.data()["tokens"].(map[string]any)
	if r := h.do("POST", "/api/v1/auth/logout", lt["access_token"].(string), map[string]any{"refresh_token": lt["refresh_token"]}); r.Status != 204 {
		t.Fatalf("logout: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": lt["refresh_token"]}); r.Status != 401 {
		t.Fatalf("refresh after logout: %d", r.Status)
	}

	// OAuth reserved
	if r := h.do("POST", "/api/v1/auth/oauth/google", "", nil); r.Status != 501 {
		t.Fatalf("oauth: %d", r.Status)
	}
}

func TestPasswordReset(t *testing.T) {
	h := newHarness(t)
	h.signup("reset@example.com")
	other := h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "reset@example.com", "password": "password1"}).data()["tokens"].(map[string]any)

	// Unknown email: still 202, no email sent.
	before := len(h.mail.Sent)
	if r := h.do("POST", "/api/v1/auth/forgot-password", "", map[string]any{"email": "ghost@example.com"}); r.Status != 202 {
		t.Fatalf("forgot unknown: %d", r.Status)
	}
	if len(h.mail.Sent) != before {
		t.Fatal("email sent for unknown address")
	}
	if r := h.do("POST", "/api/v1/auth/forgot-password", "", map[string]any{"email": "reset@example.com"}); r.Status != 202 {
		t.Fatalf("forgot: %d", r.Status)
	}
	code := h.lastCode()
	if r := h.do("POST", "/api/v1/auth/reset-password", "", map[string]any{"email": "reset@example.com", "code": code, "new_password": "newpassword2"}); r.Status != 204 {
		t.Fatalf("reset: %d %v", r.Status, r.Body)
	}
	// Code is single-use.
	if r := h.do("POST", "/api/v1/auth/reset-password", "", map[string]any{"email": "reset@example.com", "code": code, "new_password": "another3pass"}); r.Status != 422 {
		t.Fatalf("code reuse: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "reset@example.com", "password": "newpassword2"}); r.Status != 200 || r.data()["user"].(map[string]any)["email_verified"] != true {
		t.Fatalf("login with new password: %v", r.Body)
	}
	// Reset revoked existing sessions.
	if r := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": other["refresh_token"]}); r.Status != 401 {
		t.Fatalf("old session should be revoked: %d", r.Status)
	}
}

func TestCodeAttemptLimit(t *testing.T) {
	h := newHarness(t)
	s := h.signup("limit@example.com")
	code := h.lastCode()
	wrong := "000000"
	if code == wrong {
		wrong = "111111"
	}
	for i := 0; i < 5; i++ {
		h.do("POST", "/api/v1/auth/verify-email", s.access, map[string]any{"code": wrong})
	}
	if r := h.do("POST", "/api/v1/auth/verify-email", s.access, map[string]any{"code": code}); r.Status != 422 {
		t.Fatalf("code should be locked after 5 attempts: %d", r.Status)
	}
}

func TestAuthRateLimit(t *testing.T) {
	h := newHarness(t)
	var last resp
	for i := 0; i < 11; i++ {
		last = h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "x@example.com", "password": "password1"})
	}
	if last.Status != 429 || last.errCode() != "RATE_LIMITED" || last.Header.Get("Retry-After") == "" {
		t.Fatalf("expected 429 with Retry-After, got %d %v", last.Status, last.Body)
	}
}

func onboardingSubmission(foodID string) map[string]any {
	return map[string]any{
		"profile": map[string]any{
			"first_name": "Tunde", "date_of_birth": "1995-05-20", "gender": "male", "country_code": "NG",
			"height_cm": 178, "weight_kg": 64, "target_weight_kg": 72, "unit_system": "metric",
			"goal": "gain_weight", "diet_type": "omnivore", "diet_type_other": nil, "activity_level": "light",
			"exercise_days_per_week": 2, "wake_time": "06:30", "sleep_time": "22:30", "work_routine": "office_day",
			"meal_frequency": 3,
			"meal_slots": []map[string]any{
				{"slot": "breakfast", "label": "Breakfast", "time": "07:30", "enabled": true},
				{"slot": "lunch", "label": "Lunch", "time": "13:00", "enabled": true},
				{"slot": "dinner", "label": "Dinner", "time": "19:30", "enabled": true},
			},
			"budget_amount": 4000, "budget_period": "daily", "currency": "NGN", "timezone": "Africa/Lagos",
		},
		"preferences": map[string]any{
			"favourite_food_ids": []string{foodID}, "disliked_food_ids": []string{},
			"excluded_ingredients": []string{"Beans", "beans "}, "allergies": []string{}, "intolerances": []string{},
			"preferred_cuisines": []string{"nigerian"},
		},
	}
}

func TestOnboardingProfilePreferences(t *testing.T) {
	h := newHarness(t)
	s := h.signup("tunde@example.com")

	// Foods are available before verification (needed during onboarding).
	fr := h.do("GET", "/api/v1/foods?q=jollof", s.access, nil)
	items := fr.data()["items"].([]any)
	if fr.Status != 200 || len(items) == 0 {
		t.Fatalf("food search: %v", fr.Body)
	}
	jollof := items[0].(map[string]any)
	if jollof["source"].(map[string]any)["verification_status"] != "pending_review" {
		t.Fatalf("composite dish should be pending_review: %v", jollof["source"])
	}

	// Resume support
	if r := h.do("GET", "/api/v1/onboarding", s.access, nil); r.data()["current_step"].(float64) != 1 || r.data()["completed"] != false {
		t.Fatalf("initial onboarding: %v", r.Body)
	}
	if r := h.do("PUT", "/api/v1/onboarding", s.access, map[string]any{"current_step": 4, "data": map[string]any{"goal": "gain_weight"}}); r.Status != 200 {
		t.Fatalf("save: %v", r.Body)
	}
	if r := h.do("GET", "/api/v1/onboarding", s.access, nil); r.data()["current_step"].(float64) != 4 {
		t.Fatalf("resume: %v", r.Body)
	}
	if r := h.do("PUT", "/api/v1/onboarding", s.access, map[string]any{"current_step": 12, "data": map[string]any{}}); r.Status != 422 {
		t.Fatalf("bad step: %d", r.Status)
	}

	// Invalid submission returns field details.
	bad := onboardingSubmission(jollof["id"].(string))
	bad["profile"].(map[string]any)["height_cm"] = 900
	bad["profile"].(map[string]any)["timezone"] = "Mars/Base"
	r := h.do("POST", "/api/v1/onboarding/complete", s.access, bad)
	det, _ := r.Body["error"].(map[string]any)["details"].(map[string]any)
	if r.Status != 422 || det["profile.height_cm"] == nil || det["profile.timezone"] == nil {
		t.Fatalf("expected field errors, got %d %v", r.Status, r.Body)
	}

	r = h.do("POST", "/api/v1/onboarding/complete", s.access, onboardingSubmission(jollof["id"].(string)))
	if r.Status != 200 {
		t.Fatalf("complete: %d %v", r.Status, r.Body)
	}
	if r.data()["user"].(map[string]any)["onboarding_completed"] != true {
		t.Fatal("onboarding not completed")
	}
	targets := r.data()["targets"].(map[string]any)
	if targets["method"] != "mifflin_st_jeor" || targets["calories"].(float64) < 1500 {
		t.Fatalf("targets: %v", targets)
	}
	prefs := r.data()["preferences"].(map[string]any)
	if ex := prefs["excluded_ingredients"].([]any); len(ex) != 1 || ex[0] != "beans" {
		t.Fatalf("exclusions not normalised: %v", ex)
	}

	// Profile patch: partial update, read-only rejected, diet change flags plans.
	if r := h.do("PATCH", "/api/v1/profile", s.access, map[string]any{"updated_at": "x"}); r.Status != 422 {
		t.Fatalf("read-only: %d", r.Status)
	}
	if r := h.do("PATCH", "/api/v1/profile", s.access, map[string]any{"weight_kg": 65.25}); r.Status != 200 || r.data()["weight_kg"].(float64) != 65.3 || r.data()["goal"] != "gain_weight" {
		t.Fatalf("patch: %v", r.Body)
	}
	h.execFn(`INSERT INTO meal_plans (user_id, title, status, period, start_date, end_date, source, targets)
		VALUES ($1, 'Test', 'active', 'weekly', current_date, current_date + 6, 'engine', '{}')`, s.userID)
	r = h.do("PATCH", "/api/v1/profile", s.access, map[string]any{"diet_type": "vegetarian"})
	if r.Status != 200 || r.Header.Get("X-Plans-Flagged") == "" {
		t.Fatalf("diet change should flag plans: %d %v", r.Status, r.Header)
	}

	// Preferences: restriction change flags plans; unknown food rejected.
	pr := h.do("PUT", "/api/v1/preferences", s.access, map[string]any{"favourite_food_ids": []string{"00000000-0000-0000-0000-000000000001"}})
	if pr.Status != 422 {
		t.Fatalf("unknown food id: %d", pr.Status)
	}
	h.execFn(`INSERT INTO meal_plans (user_id, title, status, period, start_date, end_date, source, targets)
		VALUES ($1, 'Draft', 'draft', 'daily', current_date, current_date, 'engine', '{}')`, s.userID)
	pr = h.do("PUT", "/api/v1/preferences", s.access, map[string]any{"allergies": []string{"peanut"}, "excluded_ingredients": []string{"beans"}})
	if pr.Status != 200 || len(pr.data()["plans_flagged"].([]any)) != 1 {
		t.Fatalf("allergy change should flag the draft plan: %v", pr.Body)
	}
	pr = h.do("PUT", "/api/v1/preferences", s.access, map[string]any{"allergies": []string{"peanut"}, "excluded_ingredients": []string{"beans"}, "preferred_cuisines": []string{"asian"}})
	if len(pr.data()["plans_flagged"].([]any)) != 0 {
		t.Fatalf("non-restriction change should not flag: %v", pr.Body)
	}
}

func TestFoodsCatalogue(t *testing.T) {
	h := newHarness(t)
	s := h.signup("foods@example.com")
	// Pagination covers the whole catalogue without duplicates.
	seen := map[string]bool{}
	cursor := ""
	for i := 0; i < 20; i++ {
		path := "/api/v1/foods?limit=10"
		if cursor != "" {
			path += "&cursor=" + cursor
		}
		r := h.do("GET", path, s.access, nil)
		for _, it := range r.data()["items"].([]any) {
			id := it.(map[string]any)["id"].(string)
			if seen[id] {
				t.Fatalf("duplicate %s", id)
			}
			seen[id] = true
		}
		next, _ := r.data()["next_cursor"].(string)
		if next == "" {
			break
		}
		cursor = next
	}
	if len(seen) != 54 {
		t.Fatalf("expected 54 foods, got %d", len(seen))
	}
	// Local-name search and allergen exclusion.
	if r := h.do("GET", "/api/v1/foods?q=Iyan", s.access, nil); len(r.data()["items"].([]any)) == 0 {
		t.Fatal("local name search failed")
	}
	r := h.do("GET", "/api/v1/foods?category=legumes&exclude_allergens=egg", s.access, nil)
	for _, it := range r.data()["items"].([]any) {
		if it.(map[string]any)["name"] == "Moi moi" {
			t.Fatal("egg allergen not excluded")
		}
	}
	r = h.do("GET", "/api/v1/foods?diet=vegan&q=egg", s.access, nil)
	for _, it := range r.data()["items"].([]any) {
		if strings.Contains(it.(map[string]any)["name"].(string), "Egg") {
			t.Fatal("egg returned for vegan diet")
		}
	}
	cats := h.do("GET", "/api/v1/foods/categories", s.access, nil)
	if cats.Status != 200 {
		t.Fatalf("categories %d", cats.Status)
	}
	if r := h.do("GET", "/api/v1/foods/not-a-uuid", s.access, nil); r.Status != 404 {
		t.Fatalf("bad id: %d", r.Status)
	}
	if r := h.do("GET", "/api/v1/foods?cursor=not-a-cursor", s.access, nil); r.Status != 422 && r.Status != 400 {
		t.Fatalf("bad cursor: %d", r.Status)
	}
}

func TestAccountExportAndDelete(t *testing.T) {
	h := newHarness(t)
	s := h.verifiedUser("gone@example.com")
	h.execFn(`INSERT INTO hydration_entries (user_id, client_id, amount_ml, logged_at) VALUES ($1, gen_random_uuid(), 250, now())`, s.userID)
	ex := h.do("GET", "/api/v1/me/export", s.access, nil)
	if ex.Status != 200 || len(ex.data()["hydration_entries"].([]any)) != 1 || ex.data()["profile"] == nil {
		t.Fatalf("export: %v", ex.Body)
	}
	if r := h.do("DELETE", "/api/v1/me", s.access, map[string]any{"password": "wrong1234"}); r.Status != 401 {
		t.Fatalf("delete with wrong password: %d", r.Status)
	}
	if r := h.do("DELETE", "/api/v1/me", s.access, map[string]any{"password": "password1"}); r.Status != 204 {
		t.Fatalf("delete: %d %v", r.Status, r.Body)
	}
	if r := h.do("GET", "/api/v1/me", s.access, nil); r.Status != 401 {
		t.Fatalf("deleted user still authenticated: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": s.refresh}); r.Status != 401 {
		t.Fatalf("deleted user refresh: %d", r.Status)
	}
}

func TestAssistantStatusAndHealth(t *testing.T) {
	h := newHarness(t)
	s := h.verifiedUser("ai@example.com")
	r := h.do("GET", "/api/v1/assistant/status", s.access, nil)
	if r.Status != 200 || r.data()["configured"] != false || r.data()["model"] != nil {
		t.Fatalf("assistant status: %v", r.Body)
	}
	for _, p := range []string{"/health", "/healthz"} {
		if r := h.do("GET", p, "", nil); r.Status != 200 || r.data()["status"] != "ok" {
			t.Fatalf("%s: %d %v", p, r.Status, r.Body)
		}
	}
	for _, p := range []string{"/ready", "/readyz"} {
		if r := h.do("GET", p, "", nil); r.Status != 200 || r.data()["postgres"] != "ok" {
			t.Fatalf("%s: %d %v", p, r.Status, r.Body)
		}
	}
	if r := h.do("GET", "/api/v1", "", nil); r.Status != 200 || r.data()["version"] != "v1" {
		t.Fatalf("/api/v1: %d %v", r.Status, r.Body)
	}
	if r := h.do("GET", "/api/v1/nope", s.access, nil); r.Status != 404 || r.errCode() != "NOT_FOUND" {
		t.Fatalf("404 envelope: %v", r.Body)
	}
}

func TestStrictJSON(t *testing.T) {
	h := newHarness(t)
	r := h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "a@b.co", "password": "x", "admin": true})
	if r.Status != 422 {
		t.Fatalf("unknown field accepted: %d", r.Status)
	}
}
