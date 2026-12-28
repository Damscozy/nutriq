package app_test

import (
	"strings"
	"testing"
	"time"

	"github.com/nutriq/backend/internal/app"
)

// sent returns the subjects of the emails an address got, oldest first.
func (h *harness) sent(address string) string {
	var out []string
	for _, m := range h.mail.Sent {
		if m.To == address {
			out = append(out, m.Subject)
		}
	}
	return strings.Join(out, "\n")
}

func TestAccountEmailsPauseAndChangePassword(t *testing.T) {
	h := newHarness(t)
	const email = "acct@example.com"
	u := h.signup(email)
	if r := h.do("POST", "/api/v1/auth/verify-email", u.access, map[string]any{"code": h.lastCode()}); r.Status != 200 {
		t.Fatalf("verify: %d", r.Status)
	}
	login := func(password string) resp {
		return h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": email, "password": password, "device": "Pixel 9"})
	}
	a, b := sessionOf(t, login("password1")), sessionOf(t, login("password1"))
	if last := h.mail.Sent[len(h.mail.Sent)-1]; !strings.Contains(last.Body, "Device: Pixel 9") || !strings.Contains(last.Body, "IP address: 127.0.0.1") {
		t.Fatalf("sign-in alert: %s", last.Body)
	}

	// A wrong current password changes nothing and must not look like an expired session (401).
	change := func(current string) resp {
		return h.do("POST", "/api/v1/auth/change-password", a.access, map[string]any{"current_password": current, "new_password": "newpassword2", "confirm_password": "newpassword2"})
	}
	if r := change("wrong"); r.Status != 422 {
		t.Fatalf("wrong current password: %d", r.Status)
	}
	r := change("password1")
	if r.Status != 200 {
		t.Fatalf("change password: %d %v", r.Status, r.Body)
	}
	if x := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": b.refresh}); x.Status != 401 {
		t.Fatalf("other device survived a password change: %d", x.Status)
	}
	if x := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": r.data()["refresh_token"]}); x.Status != 200 {
		t.Fatalf("this device was signed out: %d", x.Status)
	}
	if x := login("password1"); x.Status != 401 {
		t.Fatalf("old password works: %d", x.Status)
	}

	// Pausing signs out everywhere; signing in brings the account back.
	c := sessionOf(t, login("newpassword2"))
	if x := h.do("POST", "/api/v1/me/pause", c.access, nil); x.Status != 204 {
		t.Fatalf("pause: %d %v", x.Status, x.Body)
	}
	if x := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": c.refresh}); x.Status != 401 {
		t.Fatalf("session survived a pause: %d", x.Status)
	}
	d := login("newpassword2")
	if d.Status != 200 || d.data()["user"].(map[string]any)["status"] != "active" {
		t.Fatalf("come back: %d %v", d.Status, d.Body)
	}
	if x := h.do("DELETE", "/api/v1/me", sessionOf(t, d).access, map[string]any{"password": "newpassword2"}); x.Status != 204 {
		t.Fatalf("delete: %d", x.Status)
	}
	want := strings.Join([]string{"Verify your NutriQ email", "Welcome to NutriQ", "New sign-in to your NutriQ account", "New sign-in to your NutriQ account",
		"Your NutriQ password was changed", "New sign-in to your NutriQ account", "Your NutriQ account is paused", "Welcome back to NutriQ",
		"Your NutriQ account was deleted"}, "\n")
	if got := h.sent(email); got != want {
		t.Fatalf("emails:\n%s\nwant:\n%s", got, want)
	}
}

func TestRefreshRetryAfterLostReply(t *testing.T) {
	h := newHarnessWith(t, func(d *app.Deps) { d.Config.RefreshReuseGrace = time.Minute })
	s := h.signup("lost@example.com")
	refresh := func(token string) resp {
		return h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": token})
	}
	if r := refresh(s.refresh); r.Status != 200 {
		t.Fatalf("first refresh: %d", r.Status)
	}
	again := refresh(s.refresh)
	if again.Status != 200 {
		t.Fatalf("retry within the grace period: %d", again.Status)
	}
	h.execFn(`UPDATE refresh_tokens SET rotated_at = now() - interval '2 minutes' WHERE rotated_at IS NOT NULL`)
	if r := refresh(s.refresh); r.Status != 401 {
		t.Fatalf("late reuse accepted: %d", r.Status)
	}
	if r := refresh(again.data()["refresh_token"].(string)); r.Status != 401 {
		t.Fatalf("late reuse must end the session: %d", r.Status)
	}
}
