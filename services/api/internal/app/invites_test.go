package app_test

import (
	"regexp"
	"strings"
	"testing"
)

var tempRe = regexp.MustCompile(`Your temporary password:\n(\S+)`)

func (h *harness) lastTemporary() string {
	h.t.Helper()
	m := tempRe.FindStringSubmatch(h.mail.Sent[len(h.mail.Sent)-1].Body)
	if m == nil {
		h.t.Fatal("no temporary password in the last email")
	}
	return m[1]
}

func (h *harness) login(email, password string) resp {
	return h.do("POST", "/api/v1/auth/login", "", map[string]any{"email": email, "password": password})
}

func (h *harness) firstPassword(email, temp, code, next string) resp {
	return h.do("POST", "/api/v1/auth/first-password", "", map[string]any{"email": email, "temporary_password": temp, "code": code,
		"new_password": next, "confirm_password": next})
}

func TestStaffInvite(t *testing.T) {
	h, _, boss := adminHarness(t)
	const invites, who = "/api/v1/admin/invites", "new.admin@example.com"
	invite := map[string]any{"email": " New.Admin@example.com ", "full_name": "Ngozi Bello", "role": "admin"}

	for name, bad := range map[string]map[string]any{
		"email": {"email": "nope", "full_name": "A", "role": "admin"},
		"name":  {"email": "a@example.com", "full_name": " ", "role": "admin"},
		"role":  {"email": "a@example.com", "full_name": "A", "role": "user"},
	} {
		if r := h.do("POST", invites, boss.access, bad); r.Status != 422 {
			t.Errorf("bad %s: %d", name, r.Status)
		}
	}
	customer := h.verifiedUser("customer@example.com")
	if r := h.do("POST", invites, customer.access, invite); r.Status != 403 {
		t.Fatalf("a customer invited staff: %d", r.Status)
	}

	r := h.do("POST", invites, boss.access, invite)
	id, _ := r.data()["user_id"].(string)
	if r.Status != 200 || id == "" || r.data()["expires_at"] == nil || r.data()["email_sent"] != true {
		t.Fatalf("invite: %d %v", r.Status, r.Body)
	}
	last := h.mail.Sent[len(h.mail.Sent)-1]
	temp := h.lastTemporary()
	if last.To != who || !strings.Contains(last.Body, "/admin/") {
		t.Fatalf("invite email went to %s", last.To)
	}
	if n := h.count(`SELECT count(*) FROM users WHERE email = $1 AND password_hash LIKE '%' || $2 || '%'`, who, temp); n != 0 {
		t.Fatal("the temporary password is stored")
	}
	if r := h.do("POST", invites, boss.access, invite); r.Status != 409 {
		t.Fatalf("second invite: %d", r.Status)
	}
	if r := h.do("PATCH", "/api/v1/admin/users/"+id, boss.access, map[string]any{"role": "user", "reason": "wrong person"}); r.Status != 409 {
		t.Fatalf("removing the role would leave the temporary password working: %d", r.Status)
	}

	// The temporary password opens nothing. It only sends a code.
	if r := h.login(who, temp+"x"); r.Status != 401 {
		t.Fatalf("wrong temporary password: %d", r.Status)
	}
	r = h.login(who, temp)
	if r.Status != 403 || r.errCode() != "PASSWORD_CHANGE_REQUIRED" || r.data()["tokens"] != nil {
		t.Fatalf("first sign-in: %d %v", r.Status, r.Body)
	}
	if n := h.count(`SELECT count(*) FROM refresh_tokens WHERE user_id = $1`, id); n != 0 {
		t.Fatal("a session was started")
	}
	code, next := h.lastCode(), "another"+temp[:3]+"7"
	wrong := "000000"
	if code == wrong {
		wrong = "111111"
	}
	if r := h.firstPassword(who, "nope", code, next); r.Status != 401 {
		t.Fatalf("code without the temporary password: %d", r.Status)
	}
	if r := h.firstPassword(who, temp, wrong, next); r.Status != 422 {
		t.Fatalf("wrong code: %d", r.Status)
	}
	if n := h.count(`SELECT count(*) FROM auth_codes WHERE user_id = $1 AND attempts = 1`, id); n != 1 {
		t.Fatal("the wrong code was not counted")
	}
	if r := h.firstPassword(who, temp, code, temp); r.Status != 422 {
		t.Fatalf("kept the temporary password: %d", r.Status)
	}
	if r := h.firstPassword(who, temp, code, "short"); r.Status != 422 {
		t.Fatalf("weak password: %d", r.Status)
	}
	r = h.firstPassword(who, temp, code, next)
	if r.Status != 200 {
		t.Fatalf("first password: %d %v", r.Status, r.Body)
	}
	if me := h.do("GET", "/api/v1/admin/me", sessionOf(t, r).access, nil); me.Status != 200 || me.data()["role"] != "admin" {
		t.Fatalf("dashboard after the first password: %d %v", me.Status, me.Body)
	}
	if r := h.login(who, temp); r.Status != 401 {
		t.Fatalf("the temporary password still works: %d", r.Status)
	}
	if r := h.firstPassword(who, next, code, next+"8"); r.Status != 409 {
		t.Fatalf("changed twice: %d", r.Status)
	}
	if r := h.login(who, next); r.Status != 200 {
		t.Fatalf("sign in with the new password: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/admin/users/"+id+"/invite", boss.access, nil); r.Status != 409 {
		t.Fatalf("an accepted invite was sent again: %d", r.Status)
	}
	if n := h.count(`SELECT count(*) FROM admin_audit_log WHERE entity_key = $1 AND action = 'invited'`, id); n != 1 {
		t.Fatal("the invite is not in the log")
	}
}

func TestStaffInviteAgainExpiryAndCancel(t *testing.T) {
	h, _, boss := adminHarness(t)
	const who = "analyst@example.com"
	invite := map[string]any{"email": who, "full_name": "Analyst", "role": "analyst"}
	id := h.do("POST", "/api/v1/admin/invites", boss.access, invite).data()["user_id"].(string)
	first := h.lastTemporary()
	h.login(who, first)
	code := h.lastCode()

	if r := h.do("POST", "/api/v1/admin/users/"+id+"/invite", boss.access, nil); r.Status != 200 {
		t.Fatalf("send again: %d %v", r.Status, r.Body)
	}
	second := h.lastTemporary()
	if a, b := h.login(who, first), h.firstPassword(who, second, code, "somethingnew1"); a.Status != 401 || b.Status != 422 {
		t.Fatalf("the first invite still works: %d %d", a.Status, b.Status)
	}

	h.execFn(`UPDATE users SET temp_password_expires_at = now() - interval '1 minute' WHERE id = $1`, id)
	if r := h.login(who, second); r.Status != 403 || r.errCode() != "TEMP_PASSWORD_EXPIRED" {
		t.Fatalf("expired: %d %v", r.Status, r.Body)
	}
	// Forgot password proves the same thing as the code, so it also finishes an invite.
	h.do("POST", "/api/v1/auth/forgot-password", "", map[string]any{"email": who, "client": "admin"})
	if body := h.mail.Sent[len(h.mail.Sent)-1].Body; !strings.Contains(body, "/admin/#/reset-password?token=") {
		t.Fatalf("the link must open the dashboard: %s", body)
	}
	if r := h.do("POST", "/api/v1/auth/reset-password", "", map[string]any{"token": h.lastResetToken(), "new_password": "somethingnew1", "confirm_password": "somethingnew1"}); r.Status != 204 {
		t.Fatalf("reset: %d", r.Status)
	}
	if r := h.login(who, "somethingnew1"); r.Status != 200 {
		t.Fatalf("after reset: %d", r.Status)
	}

	invite["email"] = "oops@example.com"
	id = h.do("POST", "/api/v1/admin/invites", boss.access, invite).data()["user_id"].(string)
	temp := h.lastTemporary()
	if r := h.do("DELETE", "/api/v1/admin/users/"+id+"/invite", boss.access, nil); r.Status != 204 {
		t.Fatalf("cancel: %d", r.Status)
	}
	if r := h.login("oops@example.com", temp); r.Status != 401 {
		t.Fatalf("a cancelled invite still works: %d", r.Status)
	}
	if n := h.count(`SELECT count(*) FROM users WHERE id = $1 AND role = 'user'`, id); n != 1 {
		t.Fatal("the role is still there")
	}
	if r := h.do("POST", "/api/v1/admin/invites", boss.access, invite); r.Status != 200 {
		t.Fatalf("invite after a cancel: %d", r.Status)
	}
}

// Someone who already uses the app keeps their password. Someone who only typed the address into the sign-up form does
// not, because the address may not be theirs.
func TestInviteExistingAccount(t *testing.T) {
	h, _, boss := adminHarness(t)
	h.verifiedUser("known@example.com")
	r := h.do("POST", "/api/v1/admin/invites", boss.access, map[string]any{"email": "known@example.com", "full_name": "Known", "role": "analyst"})
	if r.Status != 200 || r.data()["expires_at"] != nil {
		t.Fatalf("verified account: %d %v", r.Status, r.Body)
	}
	if r := h.login("known@example.com", "password1"); r.Status != 200 {
		t.Fatalf("their own password: %d", r.Status)
	}

	squatter := h.signup("squat@example.com")
	r = h.do("POST", "/api/v1/admin/invites", boss.access, map[string]any{"email": "squat@example.com", "full_name": "Real Owner", "role": "admin"})
	if r.Status != 200 || r.data()["expires_at"] == nil {
		t.Fatalf("unverified account: %d %v", r.Status, r.Body)
	}
	if r := h.login("squat@example.com", "password1"); r.Status != 401 {
		t.Fatalf("the squatter's password still works: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/auth/refresh", "", map[string]any{"refresh_token": squatter.refresh}); r.Status != 401 {
		t.Fatalf("the squatter's session still works: %d", r.Status)
	}
	if r := h.do("GET", "/api/v1/admin/me", squatter.access, nil); r.Status != 403 {
		t.Fatalf("the squatter opened the dashboard: %d", r.Status)
	}
}
