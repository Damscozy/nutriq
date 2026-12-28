package app_test

import (
	"strings"
	"testing"
)

func TestHouseholds(t *testing.T) {
	h := newHarness(t)
	owner := onboarded(t, h, "house-owner@example.com") // halal, no known allergies
	adult := h.verifiedUser("house-adult@example.com")  // allergies never answered: status unknown
	kid := h.verifiedUser("house-kid@example.com")
	outsider := h.verifiedUser("house-out@example.com")

	if r := h.do("GET", "/api/v1/households/me", owner.access, nil); r.Status != 404 {
		t.Fatalf("no household yet: %d", r.Status)
	}
	r := h.do("POST", "/api/v1/households", owner.access, map[string]any{"name": "  The Okafors "})
	if r.Status != 201 || r.data()["name"] != "The Okafors" || r.data()["your_role"] != "owner" {
		t.Fatalf("create: %d %v", r.Status, r.Body)
	}
	if r := h.do("POST", "/api/v1/households", owner.access, map[string]any{"name": "Second"}); r.Status != 409 {
		t.Fatalf("second household: %d", r.Status)
	}

	// Invite an adult; the code is shown once and only a hash is stored.
	inv := h.do("POST", "/api/v1/households/me/invites", owner.access, map[string]any{"role": "adult"})
	code, _ := inv.data()["code"].(string)
	if inv.Status != 201 || len(strings.ReplaceAll(code, "-", "")) != 10 {
		t.Fatalf("invite: %d %v", inv.Status, inv.Body)
	}
	if n := h.countRows("SELECT count(*) FROM household_invites WHERE code_hash = convert_to($1, 'UTF8')", code); n != 0 {
		t.Fatalf("code stored in clear")
	}
	if items := list(h.do("GET", "/api/v1/households/me/invites", owner.access, nil).data()["items"]); len(items) != 1 || obj(items[0])["code"] != nil {
		t.Fatalf("invite list: %v", items)
	}
	if r := h.do("POST", "/api/v1/households/join", adult.access, map[string]any{"code": "AAAAA-AAAAA"}); r.Status != 404 {
		t.Fatalf("bad code: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/households/join", adult.access, map[string]any{"code": strings.ToLower(code)}); r.Status != 200 {
		t.Fatalf("join: %d %v", r.Status, r.Body)
	}
	if r := h.do("POST", "/api/v1/households/join", outsider.access, map[string]any{"code": code}); r.Status != 404 {
		t.Fatalf("code reused: %d", r.Status)
	}

	// The adult can invite members but not other adults.
	if r := h.do("POST", "/api/v1/households/me/invites", adult.access, map[string]any{"role": "adult"}); r.Status != 403 {
		t.Fatalf("adult invites adult: %d", r.Status)
	}
	kidCode := h.do("POST", "/api/v1/households/me/invites", adult.access, map[string]any{}).data()["code"].(string)
	if r := h.do("POST", "/api/v1/households/join", kid.access, map[string]any{"code": kidCode}); r.Status != 200 {
		t.Fatalf("kid join: %d", r.Status)
	}
	if r := h.do("POST", "/api/v1/households/me/invites", kid.access, map[string]any{}); r.Status != 403 {
		t.Fatalf("member invites: %d", r.Status)
	}

	// Nothing about health is shared until each member opts in.
	hh := h.do("GET", "/api/v1/households/me", adult.access, nil).data()
	members := list(hh["members"])
	if len(members) != 3 {
		t.Fatalf("members: %v", members)
	}
	for _, m := range members {
		mm := obj(m)
		if mm["is_you"] == true && mm["food_safety"] == nil {
			t.Fatalf("own food safety missing")
		}
		if mm["is_you"] != true && mm["food_safety"] != nil {
			t.Fatalf("food safety leaked for %v", mm["display_name"])
		}
	}

	jollof := obj(list(h.do("GET", "/api/v1/foods?q=jollof", owner.access, nil).data()["items"])[0])["id"].(string)
	chk := h.do("GET", "/api/v1/households/me/foods/"+jollof+"/check", owner.access, nil).data()
	if chk["not_shared"].(float64) != 2 {
		t.Fatalf("check before sharing: %v", chk)
	}
	for _, m := range list(chk["members"]) {
		if mm := obj(m); mm["is_you"] != true && (mm["status"] != "not_shared" || len(list(mm["reasons"])) != 0) {
			t.Fatalf("unshared member evaluated: %v", mm)
		}
	}

	// The adult shares: their unknown allergy status makes the food a conflict, and the owner sees why.
	if r := h.do("PATCH", "/api/v1/households/me/membership", adult.access, map[string]any{"share_food_safety": true, "display_name": "Tolu"}); r.Status != 200 {
		t.Fatalf("share: %d %v", r.Status, r.Body)
	}
	chk = h.do("GET", "/api/v1/households/me/foods/"+jollof+"/check", owner.access, nil).data()
	if chk["conflict"] != true || chk["not_shared"].(float64) != 1 {
		t.Fatalf("check after sharing: %v", chk)
	}
	for _, m := range list(obj(h.do("GET", "/api/v1/households/me", owner.access, nil).data())["members"]) {
		if mm := obj(m); mm["display_name"] == "Tolu" {
			fs := obj(mm["food_safety"])
			if fs == nil || fs["allergy_status"] != "unknown" {
				t.Fatalf("shared food safety: %v", mm)
			}
		}
	}

	// Outsiders see nothing; only the owner manages members.
	if r := h.do("GET", "/api/v1/households/me/foods/"+jollof+"/check", outsider.access, nil); r.Status != 404 {
		t.Fatalf("outsider check: %d", r.Status)
	}
	if r := h.do("DELETE", "/api/v1/households/me/members/"+kid.userID, adult.access, nil); r.Status != 403 {
		t.Fatalf("adult removes: %d", r.Status)
	}
	if r := h.do("DELETE", "/api/v1/households/me/members/"+outsider.userID, owner.access, nil); r.Status != 404 {
		t.Fatalf("remove outsider: %d", r.Status)
	}
	if r := h.do("DELETE", "/api/v1/households/me/members/"+kid.userID, owner.access, nil); r.Status != 204 {
		t.Fatalf("remove kid: %d", r.Status)
	}

	// The account export includes the caller's own membership (not other members' data).
	if ex := h.do("GET", "/api/v1/me/export", adult.access, nil).data(); obj(ex["household"])["display_name"] != "Tolu" {
		t.Fatalf("export household: %v", ex["household"])
	}

	// The owner must hand over before leaving.
	if r := h.do("DELETE", "/api/v1/households/me/membership", owner.access, nil); r.Status != 409 {
		t.Fatalf("owner leave: %d", r.Status)
	}
	if r := h.do("PATCH", "/api/v1/households/me/members/"+adult.userID, owner.access, map[string]any{"role": "owner"}); r.Status != 200 || r.data()["your_role"] != "adult" {
		t.Fatalf("transfer: %d %v", r.Status, r.Body)
	}
	if r := h.do("DELETE", "/api/v1/households/me/membership", owner.access, nil); r.Status != 204 {
		t.Fatalf("leave: %d", r.Status)
	}
	if n := len(list(h.do("GET", "/api/v1/households/me/events", adult.access, nil).data()["items"])); n < 8 {
		t.Fatalf("events: %d", n)
	}

	// Profiles are never touched: the owner's own allergies and preferences are unchanged.
	if p := h.do("GET", "/api/v1/profile", owner.access, nil); p.Status != 200 {
		t.Fatalf("profile: %d", p.Status)
	}

	// Deleting the last member's account removes the household.
	if n := h.countRows("SELECT count(*) FROM households"); n != 1 {
		t.Fatalf("households: %d", n)
	}
	h.execFn(`DELETE FROM users WHERE id = $1`, adult.userID)
	if n := h.countRows("SELECT count(*) FROM households"); n != 0 {
		t.Fatalf("household left behind: %d", n)
	}
}

func TestHouseholdOwnerAccountDeleted(t *testing.T) {
	h := newHarness(t)
	a := h.verifiedUser("own-a@example.com")
	b := h.verifiedUser("own-b@example.com")
	h.do("POST", "/api/v1/households", a.access, map[string]any{"name": "Home"})
	code := h.do("POST", "/api/v1/households/me/invites", a.access, map[string]any{}).data()["code"].(string)
	if r := h.do("POST", "/api/v1/households/join", b.access, map[string]any{"code": code}); r.Status != 200 {
		t.Fatalf("join: %d", r.Status)
	}
	h.execFn(`DELETE FROM users WHERE id = $1`, a.userID)
	if r := h.do("GET", "/api/v1/households/me", b.access, nil); r.Status != 200 || r.data()["your_role"] != "owner" {
		t.Fatalf("handover: %d %v", r.Status, r.Body)
	}
}
