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

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/nutriq/backend/internal/app"
	"github.com/nutriq/backend/internal/config"
	"github.com/nutriq/backend/internal/notifications/mailer"
	"github.com/nutriq/backend/internal/testutil"
)

type harness struct {
	t      *testing.T
	srv    *httptest.Server
	mail   *mailer.Recorder
	app    *app.App
	pool   *pgxpool.Pool
	execFn func(sql string, args ...any)
}

// unlimited lets functional tests make many auth calls; TestAuthRateLimit uses the real in-memory limiter.
type unlimited struct{}

func (unlimited) Allow(context.Context, string, int, time.Duration) (bool, int, error) {
	return true, 0, nil
}

func newHarness(t *testing.T) *harness { return newHarnessWith(t, nil) }

func newHarnessWith(t *testing.T, opt func(*app.Deps)) *harness {
	pool := testutil.DB(t)
	rec := &mailer.Recorder{}
	cfg := config.Config{Env: "test", AdminURL: "https://admin.test/admin/", JWTSecret: []byte(strings.Repeat("k", 32)), AccessTokenTTL: 15 * time.Minute,
		RefreshTokenTTL: 24 * time.Hour, BcryptCost: 4, MailDriver: "log"}
	deps := app.Deps{Config: cfg, Pool: pool, Limiter: unlimited{}, Mailer: rec}
	if opt != nil {
		opt(&deps)
	}
	a := app.New(deps)
	h := &harness{t: t, srv: newServer(t, a), mail: rec, app: a, pool: pool}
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
	if len(seen) != 102 {
		t.Fatalf("expected 102 foods, got %d", len(seen))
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
