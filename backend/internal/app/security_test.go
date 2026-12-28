package app_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/nutriq/backend/internal/app"
	"github.com/nutriq/backend/internal/platform/ratelimit"
)

func limited(t *testing.T) *harness {
	return newHarnessWith(t, func(d *app.Deps) {
		d.Limiter = ratelimit.NewMemory()
		d.Config.TrustProxyHeaders = true
	})
}

// from sends a public request as if it came from the given address.
func (h *harness) from(ip, path string, body string) int {
	h.t.Helper()
	req, _ := http.NewRequest("POST", h.srv.URL+path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Forwarded-For", ip)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		h.t.Fatal(err)
	}
	_ = res.Body.Close()
	return res.StatusCode
}

// An access token must stop working as soon as its session ends, not when it expires.
func TestEndedSessionsLoseAccessAtOnce(t *testing.T) {
	h := newHarness(t)
	login := func(email string) session {
		return sessionOf(t, h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": email, "password": "password1"}))
	}
	status := func(s session) int { return h.do("GET", "/api/v1/me/export", s.access, nil).Status }

	a := h.verifiedUser("ended@example.com")
	b := login("ended@example.com")
	if r := h.do("POST", "/api/v1/auth/logout", b.access, map[string]any{"refresh_token": b.refresh}); r.Status != 204 {
		t.Fatalf("logout: %d", r.Status)
	}
	if got := status(b); got != 401 {
		t.Errorf("signed-out session: %d, want 401", got)
	}
	if got := status(a); got != 200 {
		t.Errorf("the other session was cut off too: %d", got)
	}

	// A refresh replaces the refresh token but keeps the session, so the older access token still works.
	if r := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": a.refresh}); r.Status != 200 {
		t.Fatalf("refresh: %d", r.Status)
	}
	if got := status(a); got != 200 {
		t.Errorf("after a refresh: %d, want 200", got)
	}

	if r := h.do("POST", "/api/v1/auth/logout-all", a.access, nil); r.Status != 204 {
		t.Fatalf("logout-all: %d", r.Status)
	}
	if got := status(a); got != 401 {
		t.Errorf("after signing out everywhere: %d, want 401", got)
	}

	// Suspension also covers the endpoints that work before email verification.
	c := login("ended@example.com")
	h.execFn(`UPDATE users SET status = 'suspended' WHERE email = 'ended@example.com'`)
	if r := h.do("GET", "/api/v1/me/export", c.access, nil); r.Status != 403 || r.errCode() != "ACCOUNT_DISABLED" {
		t.Errorf("suspended: %d %s, want 403 ACCOUNT_DISABLED", r.Status, r.errCode())
	}

	d := h.verifiedUser("gone@example.com")
	h.execFn(`DELETE FROM users WHERE email = 'gone@example.com'`)
	if got := status(d); got != 401 {
		t.Errorf("deleted account: %d, want 401", got)
	}
}

// Many addresses guessing one account's password are stopped together, and unknown accounts look the same.
func TestPasswordGuessingIsLimitedPerAccount(t *testing.T) {
	h := limited(t)
	if got := h.from("192.0.2.1", "/api/v1/auth/register", `{"full_name":"Ada Obi","email":"guess@example.com","password":"password1","confirm_password":"password1","accept_terms":true}`); got != 201 {
		t.Fatalf("register: %d", got)
	}
	for _, email := range []string{"guess@example.com", "nobody@example.com"} {
		var last int
		for i := range 60 {
			last = h.from(fmt.Sprintf("198.51.100.%d", i), "/api/v1/auth/login", fmt.Sprintf(`{"email":%q,"password":"wrong%d"}`, email, i))
		}
		if last != 429 {
			t.Errorf("%s: 60 guesses from 60 addresses ended with %d, want 429", email, last)
		}
	}

	// One address cannot lock the owner out: it runs out of tries long before the account does.
	if got := h.from("192.0.2.2", "/api/v1/auth/register", `{"full_name":"Ada Obi","email":"lock@example.com","password":"password1","confirm_password":"password1","accept_terms":true}`); got != 201 {
		t.Fatalf("register: %d", got)
	}
	for i := range 60 {
		h.from("203.0.113.9", "/api/v1/auth/login", fmt.Sprintf(`{"email":"lock@example.com","password":"wrong%d"}`, i))
	}
	if got := h.from("203.0.113.10", "/api/v1/auth/login", `{"email":"LOCK@example.com ","password":"password1"}`); got != 200 {
		t.Errorf("the owner, from another address: %d, want 200", got)
	}
}

// One IPv6 customer owns at least a /64, so changing the lower half must not reset the limit.
func TestIPLimitCountsAnIPv6NetworkOnce(t *testing.T) {
	h := limited(t)
	var last int
	for i := range 12 {
		last = h.from(fmt.Sprintf("2001:db8:1:2::%x", i+1), "/api/v1/auth/reset-password", `{"token":"x"}`)
	}
	if last != 429 {
		t.Errorf("12 requests from one /64 ended with %d, want 429", last)
	}
	if got := h.from("2001:db8:1:3::1", "/api/v1/auth/reset-password", `{"token":"x"}`); got == 429 {
		t.Error("another network was limited too")
	}
}

func TestEmailsAndCodesAreLimited(t *testing.T) {
	h := limited(t)
	s := h.signup("codes@example.com")

	last := 0
	for range 10 {
		last = h.do("POST", "/api/v1/auth/resend-verification", s.access, nil).Status
	}
	if last != 429 {
		t.Errorf("10 resends ended with %d, want 429", last)
	}
	for range 12 {
		last = h.do("POST", "/api/v1/auth/verify-email", s.access, map[string]any{"code": "nope"}).Status
	}
	if last != 429 {
		t.Errorf("12 code guesses ended with %d, want 429", last)
	}
	for i := range 8 {
		last = h.from(fmt.Sprintf("198.51.100.%d", i), "/api/v1/auth/forgot-password", `{"email":"codes@example.com"}`)
	}
	if last != 429 {
		t.Errorf("8 reset emails to one address ended with %d, want 429", last)
	}
	for i := range 12 {
		last = h.do("DELETE", "/api/v1/me", s.access, map[string]any{"password": fmt.Sprint("wrong", i)}).Status
	}
	if last != 429 {
		t.Errorf("12 password guesses on account deletion ended with %d, want 429", last)
	}
	if got := h.do("POST", "/api/v1/auth/change-password", s.access, map[string]any{"current_password": "x", "new_password": "newpassword2", "confirm_password": "newpassword2"}).Status; got != 429 {
		t.Errorf("change-password must share that limit: %d", got)
	}
}

// Someone who leaves a household, is removed or loses the right to invite must not keep a working invite code.
func TestInvitesEndWithTheRightToInvite(t *testing.T) {
	for _, how := range []string{"removed", "left", "demoted"} {
		t.Run(how, func(t *testing.T) {
			h := newHarness(t)
			owner, adult, other := h.verifiedUser("inv-owner@example.com"), h.verifiedUser("inv-adult@example.com"), h.verifiedUser("inv-other@example.com")
			h.do("POST", "/api/v1/households", owner.access, map[string]any{"name": "Home"})
			invite := func(s session, role string) any {
				return h.do("POST", "/api/v1/households/me/invites", s.access, map[string]any{"role": role}).data()["code"]
			}
			if r := h.do("POST", "/api/v1/households/join", adult.access, map[string]any{"code": invite(owner, "adult")}); r.Status != 200 {
				t.Fatalf("join: %d", r.Status)
			}
			code, ownersCode := invite(adult, "member"), invite(owner, "member")
			var r resp
			switch how {
			case "removed":
				r = h.do("DELETE", "/api/v1/households/me/members/"+adult.userID, owner.access, nil)
			case "left":
				r = h.do("DELETE", "/api/v1/households/me/membership", adult.access, nil)
			case "demoted":
				r = h.do("PATCH", "/api/v1/households/me/members/"+adult.userID, owner.access, map[string]any{"role": "member"})
			}
			if r.Status >= 300 {
				t.Fatalf("%s: %d", how, r.Status)
			}
			if r := h.do("POST", "/api/v1/households/join", other.access, map[string]any{"code": code}); r.Status != 404 {
				t.Errorf("their old code: %d, want 404", r.Status)
			}
			if r := h.do("POST", "/api/v1/households/join", other.access, map[string]any{"code": ownersCode}); r.Status != 200 {
				t.Errorf("the owner's code stopped working: %d", r.Status)
			}
		})
	}
}

// A name is typed by whoever signs up, for any email address, so it must not put a link into our emails.
func TestNamesCannotPutLinksInEmails(t *testing.T) {
	h := newHarness(t)
	body := registerBody("victim@example.com")
	body["full_name"] = "evil.example/win Prize"
	if r := h.do("POST", "/api/v1/auth/register", "", body); r.Status != 201 {
		t.Fatalf("register: %d", r.Status)
	}
	if m := h.mail.Sent[len(h.mail.Sent)-1]; strings.Contains(m.Body+m.HTML+m.Subject, "evil.example") {
		t.Errorf("the email carries the link: %s", m.Body)
	}
}

// The docs page runs a script from another site, on the same origin as the admin dashboard.
func TestAPIDocsAreNotServedInProduction(t *testing.T) {
	for env, want := range map[string]int{"development": 200, "production": 404} {
		h := newHarnessWith(t, func(d *app.Deps) { d.Config.Env = env })
		for _, p := range []string{"/api/docs", "/api/docs/openapi.yaml"} {
			if r := h.do("GET", p, "", nil); r.Status != want {
				t.Errorf("%s in %s: %d, want %d", p, env, r.Status, want)
			}
		}
	}
}
