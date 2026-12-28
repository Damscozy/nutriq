package app_test

import (
	"context"
	"regexp"
	"testing"

	"github.com/nutriq/backend/internal/app"
	"github.com/nutriq/backend/internal/integrations/google/googletest"
	"github.com/nutriq/backend/internal/platform/ratelimit"
)

type session struct{ access, refresh, userID string }

func sessionOf(t *testing.T, r resp) session {
	t.Helper()
	tok, ok := r.data()["tokens"].(map[string]any)
	if !ok {
		t.Fatalf("no tokens in %d %v", r.Status, r.Body)
	}
	return session{access: tok["access_token"].(string), refresh: tok["refresh_token"].(string), userID: r.data()["user"].(map[string]any)["id"].(string)}
}

func registerBody(email string) map[string]any {
	return map[string]any{"full_name": "Ada Obi", "email": email, "password": "password1", "confirm_password": "password1", "accept_terms": true}
}

func (h *harness) signup(email string) session {
	h.t.Helper()
	r := h.do("POST", "/api/v1/auth/register", "", registerBody(email))
	if r.Status != 201 {
		h.t.Fatalf("register status %d %v", r.Status, r.Body)
	}
	return sessionOf(h.t, r)
}

func (h *harness) verifiedUser(email string) session {
	s := h.signup(email)
	if r := h.do("POST", "/api/v1/auth/verify-email", s.access, map[string]any{"code": h.lastCode()}); r.Status != 200 {
		h.t.Fatalf("verify: %d %v", r.Status, r.Body)
	}
	return s
}

func (h *harness) count(sql string, args ...any) int {
	h.t.Helper()
	var n int
	if err := h.pool.QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
		h.t.Fatalf("count: %v", err)
	}
	return n
}

func TestRegisterAndLogin(t *testing.T) {
	h := newHarness(t)

	// Field-level validation, including the password policy, confirmation and terms.
	r := h.do("POST", "/api/v1/auth/register", "", map[string]any{"full_name": "", "email": "bad", "password": "short", "confirm_password": "other", "accept_terms": false})
	det, _ := r.Body["error"].(map[string]any)["details"].(map[string]any)
	if r.Status != 422 || r.errCode() != "VALIDATION_FAILED" || len(det) != 5 {
		t.Fatalf("expected 5 field errors, got %d %v", r.Status, r.Body)
	}
	if r.Header.Get("X-Request-ID") == "" {
		t.Fatal("missing X-Request-ID")
	}
	// Unknown fields are rejected (no mass assignment of e.g. status or email_verified).
	body := registerBody("mass@example.com")
	body["status"] = "active"
	if r := h.do("POST", "/api/v1/auth/register", "", body); r.Status != 422 || details(r)["status"] == nil {
		t.Fatalf("unknown field accepted: %d", r.Status)
	}

	// Successful registration records the accepted Terms and Privacy versions.
	r = h.do("POST", "/api/v1/auth/register", "", registerBody("Ada@Example.com"))
	if r.Status != 201 || r.data()["new_user"] != true {
		t.Fatalf("register: %d %v", r.Status, r.Body)
	}
	s := sessionOf(t, r)
	u := r.data()["user"].(map[string]any)
	if u["full_name"] != "Ada Obi" || u["first_name"] != "Ada" || u["email"] != "ada@example.com" || u["status"] != "active" || u["has_password"] != true {
		t.Fatalf("user: %v", u)
	}
	if n := h.count(`SELECT count(*) FROM user_consents WHERE user_id = $1 AND source = 'register'`, s.userID); n != 2 {
		t.Fatalf("consents recorded: %d", n)
	}
	if n := h.count(`SELECT count(*) FROM users WHERE password_hash LIKE '$2%' AND email = 'ada@example.com'`); n != 1 {
		t.Fatal("password not stored as a bcrypt hash")
	}

	// Duplicate (case-insensitive).
	if r := h.do("POST", "/api/v1/auth/register", "", registerBody("ADA@example.com")); r.Status != 409 || r.errCode() != "EMAIL_TAKEN" {
		t.Fatalf("duplicate: %d %v", r.Status, r.Body)
	}

	// /auth/me and email verification gate.
	if r := h.do("GET", "/api/v1/auth/me", s.access, nil); r.Status != 200 || r.data()["email_verified"] != false {
		t.Fatalf("me: %v", r.Body)
	}
	if r := h.do("GET", "/api/v1/subscription", s.access, nil); r.Status != 403 || r.errCode() != "EMAIL_NOT_VERIFIED" {
		t.Fatalf("expected EMAIL_NOT_VERIFIED, got %d %v", r.Status, r.Body)
	}
	code := h.lastCode()
	wrong := "000000"
	if code == wrong {
		wrong = "111111"
	}
	if r := h.do("POST", "/api/v1/auth/verify-email", s.access, map[string]any{"code": wrong}); r.Status != 422 {
		t.Fatalf("wrong code accepted: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/auth/verify-email", s.access, map[string]any{"code": code}); r.Status != 200 || r.data()["email_verified"] != true || r.data()["email_verified_at"] == nil {
		t.Fatalf("verify: %d %v", r.Status, r.Body)
	}

	// Login: the same error for a wrong password and an unknown email (no enumeration).
	a := h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "ada@example.com", "password": "wrongpass1"})
	b := h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "nobody@example.com", "password": "wrongpass1"})
	if a.Status != 401 || b.Status != 401 || a.errCode() != "INVALID_CREDENTIALS" || b.errCode() != "INVALID_CREDENTIALS" ||
		a.Body["error"].(map[string]any)["message"] != b.Body["error"].(map[string]any)["message"] {
		t.Fatalf("login errors differ: %v / %v", a.Body, b.Body)
	}
	if r := h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "ADA@example.com", "password": "password1"}); r.Status != 200 {
		t.Fatalf("login: %v", r.Body)
	}

	// Password policy is published for the app.
	cfg := h.do("GET", "/api/v1/auth/config", "", nil)
	if cfg.Status != 200 || cfg.data()["password_policy"].(map[string]any)["min_length"].(float64) != 8 || cfg.data()["google_enabled"] != false {
		t.Fatalf("auth config: %v", cfg.Body)
	}
}

func TestSessions(t *testing.T) {
	h := newHarness(t)
	s := h.verifiedUser("sess@example.com")

	// Rotation and reuse detection.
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
	if r := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": newRefresh}); r.Status != 401 {
		t.Fatalf("reuse must revoke the whole family: %d", r.Status)
	}
	if r := h.do("GET", "/api/v1/auth/me", "garbage", nil); r.Status != 401 || r.errCode() != "UNAUTHENTICATED" {
		t.Fatalf("garbage token: %v", r.Body)
	}

	login := func() session {
		return sessionOf(t, h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "sess@example.com", "password": "password1"}))
	}
	// Logout ends one session only.
	a, b := login(), login()
	if r := h.do("POST", "/api/v1/auth/logout", a.access, map[string]any{"refresh_token": a.refresh}); r.Status != 204 {
		t.Fatalf("logout: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": a.refresh}); r.Status != 401 {
		t.Fatalf("refresh after logout: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": b.refresh}); r.Status != 200 {
		t.Fatalf("other session should survive logout: %d", r.Status)
	}

	// Logout-all ends every session.
	c, d := login(), login()
	if r := h.do("POST", "/api/v1/auth/logout-all", c.access, nil); r.Status != 204 {
		t.Fatalf("logout-all: %d", r.Status)
	}
	for _, x := range []session{c, d} {
		if r := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": x.refresh}); r.Status != 401 {
			t.Fatalf("session survived logout-all: %d", r.Status)
		}
	}

	// A suspended account cannot sign in, refresh or use gated endpoints.
	e := login()
	h.execFn(`UPDATE users SET status = 'suspended' WHERE email = 'sess@example.com'`)
	if r := h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "sess@example.com", "password": "password1"}); r.Status != 403 || r.errCode() != "ACCOUNT_DISABLED" {
		t.Fatalf("suspended login: %d %v", r.Status, r.Body)
	}
	if r := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": e.refresh}); r.Status != 403 {
		t.Fatalf("suspended refresh: %d", r.Status)
	}
	if r := h.do("GET", "/api/v1/subscription", e.access, nil); r.Status != 403 || r.errCode() != "ACCOUNT_DISABLED" {
		t.Fatalf("suspended request: %d %v", r.Status, r.Body)
	}
	// A wrong password never reveals the status.
	if r := h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "sess@example.com", "password": "nope12345"}); r.errCode() != "INVALID_CREDENTIALS" {
		t.Fatalf("status leaked: %v", r.Body)
	}
}

var resetTokenRe = regexp.MustCompile(`token=([A-Za-z0-9_-]{43})`)

func (h *harness) lastResetToken() string {
	h.t.Helper()
	m := resetTokenRe.FindStringSubmatch(h.mail.Sent[len(h.mail.Sent)-1].Body)
	if m == nil {
		h.t.Fatal("no reset link in email")
	}
	return m[1]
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
	h.do("POST", "/api/v1/auth/forgot-password", "", map[string]any{"email": "reset@example.com"})
	first := h.lastResetToken()
	h.do("POST", "/api/v1/auth/forgot-password", "", map[string]any{"email": "reset@example.com"})
	token := h.lastResetToken()
	if n := h.count(`SELECT count(*) FROM password_reset_tokens WHERE token_hash = sha256($1::text::bytea)`, token); n != 1 {
		t.Fatal("reset token must be stored hashed")
	}
	// Requesting a new link invalidates the previous one.
	if r := h.do("POST", "/api/v1/auth/reset-password", "", map[string]any{"token": first, "new_password": "newpassword2", "confirm_password": "newpassword2"}); r.Status != 422 {
		t.Fatalf("superseded token accepted: %d", r.Status)
	}
	// Policy and confirmation are checked.
	if r := h.do("POST", "/api/v1/auth/reset-password", "", map[string]any{"token": token, "new_password": "short", "confirm_password": "x"}); r.Status != 422 {
		t.Fatalf("weak password accepted: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/auth/reset-password", "", map[string]any{"token": token, "new_password": "newpassword2", "confirm_password": "newpassword2"}); r.Status != 204 {
		t.Fatalf("reset: %d %v", r.Status, r.Body)
	}
	// Single use.
	if r := h.do("POST", "/api/v1/auth/reset-password", "", map[string]any{"token": token, "new_password": "another3pass", "confirm_password": "another3pass"}); r.Status != 422 {
		t.Fatalf("token reuse: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "reset@example.com", "password": "newpassword2"}); r.Status != 200 || r.data()["user"].(map[string]any)["email_verified"] != true {
		t.Fatalf("login with new password: %v", r.Body)
	}
	if r := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": other["refresh_token"]}); r.Status != 401 {
		t.Fatalf("old session should be revoked: %d", r.Status)
	}
	// Expired tokens are rejected.
	h.do("POST", "/api/v1/auth/forgot-password", "", map[string]any{"email": "reset@example.com"})
	expired := h.lastResetToken()
	h.execFn(`UPDATE password_reset_tokens SET expires_at = now() - interval '1 minute' WHERE used_at IS NULL`)
	if r := h.do("POST", "/api/v1/auth/reset-password", "", map[string]any{"token": expired, "new_password": "newpassword3", "confirm_password": "newpassword3"}); r.Status != 422 {
		t.Fatalf("expired token accepted: %d", r.Status)
	}
}

func TestGoogleSignIn(t *testing.T) {
	// Not configured: a clear 503, never a fake success.
	if r := newHarness(t).do("POST", "/api/v1/auth/google", "", map[string]any{"id_token": "x"}); r.Status != 503 || r.errCode() != "NOT_CONFIGURED" {
		t.Fatalf("unconfigured: %d %v", r.Status, r.Body)
	}

	g := googletest.New(t)
	h := newHarnessWith(t, func(d *app.Deps) { d.Google = g.Verifier() })
	if r := h.do("GET", "/api/v1/auth/config", "", nil); r.data()["google_enabled"] != true {
		t.Fatalf("config: %v", r.Body)
	}

	// Tokens that fail verification.
	for name, tok := range map[string]string{
		"wrong audience": g.Token(t, "g-1", "new@example.com", true, map[string]any{"aud": "someone-else"}),
		"wrong issuer":   g.Token(t, "g-1", "new@example.com", true, map[string]any{"iss": "https://evil.example"}),
		"expired":        g.Token(t, "g-1", "new@example.com", true, map[string]any{"exp": 1}),
		"garbage":        "abc.def.ghi",
	} {
		if r := h.do("POST", "/api/v1/auth/google", "", map[string]any{"id_token": tok, "accept_terms": true}); r.Status != 401 {
			t.Errorf("%s: %d %v", name, r.Status, r.Body)
		}
	}
	if r := h.do("POST", "/api/v1/auth/google", "", map[string]any{"id_token": g.Token(t, "g-1", "new@example.com", false, nil), "accept_terms": true}); r.Status != 422 {
		t.Fatalf("unverified Google email: %d", r.Status)
	}

	// First-time user: terms required, then created (verified, no password).
	tok := g.Token(t, "g-1", "New@Example.com", true, map[string]any{"name": "Chidi Okafor"})
	if r := h.do("POST", "/api/v1/auth/google", "", map[string]any{"id_token": tok}); r.Status != 422 {
		t.Fatalf("terms not required: %d", r.Status)
	}
	r := h.do("POST", "/api/v1/auth/google", "", map[string]any{"id_token": tok, "accept_terms": true})
	if r.Status != 201 || r.data()["new_user"] != true {
		t.Fatalf("google create: %d %v", r.Status, r.Body)
	}
	u := r.data()["user"].(map[string]any)
	if u["email"] != "new@example.com" || u["email_verified"] != true || u["has_password"] != false || u["full_name"] != "Chidi Okafor" {
		t.Fatalf("google user: %v", u)
	}
	// Returning user: same account, no duplicate.
	r2 := h.do("POST", "/api/v1/auth/google", "", map[string]any{"id_token": g.Token(t, "g-1", "new@example.com", true, nil)})
	if r2.Status != 200 || r2.data()["user"].(map[string]any)["id"] != u["id"] {
		t.Fatalf("google returning: %d %v", r2.Status, r2.Body)
	}
	if n := h.count(`SELECT count(*) FROM users WHERE email = 'new@example.com'`); n != 1 {
		t.Fatalf("duplicate accounts: %d", n)
	}

	// Existing verified email/password account: linked, password kept.
	ver := h.verifiedUser("linked@example.com")
	r = h.do("POST", "/api/v1/auth/google", "", map[string]any{"id_token": g.Token(t, "g-2", "linked@example.com", true, nil)})
	if r.Status != 200 || r.data()["user"].(map[string]any)["id"] != ver.userID {
		t.Fatalf("link verified: %d %v", r.Status, r.Body)
	}
	if r := h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "linked@example.com", "password": "password1"}); r.Status != 200 {
		t.Fatalf("password login after linking: %d", r.Status)
	}

	// Existing UNVERIFIED account (possibly registered by someone else): password removed, sessions revoked.
	squat := h.signup("victim@example.com")
	r = h.do("POST", "/api/v1/auth/google", "", map[string]any{"id_token": g.Token(t, "g-3", "victim@example.com", true, nil)})
	if r.Status != 200 || r.data()["user"].(map[string]any)["has_password"] != false {
		t.Fatalf("link unverified: %d %v", r.Status, r.Body)
	}
	if r := h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "victim@example.com", "password": "password1"}); r.Status != 401 {
		t.Fatalf("squatter password still works: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": squat.refresh}); r.Status != 401 {
		t.Fatalf("squatter session survived: %d", r.Status)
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
	h := newHarnessWith(t, func(d *app.Deps) { d.Limiter = ratelimit.NewMemory() })
	var last resp
	for i := 0; i < 11; i++ {
		last = h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": "x@example.com", "password": "password1"})
	}
	if last.Status != 429 || last.errCode() != "RATE_LIMITED" || last.Header.Get("Retry-After") == "" {
		t.Fatalf("expected 429 with Retry-After, got %d %v", last.Status, last.Body)
	}
}
