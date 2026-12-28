package app_test

import "testing"

func TestRegionsCatalogueAndProfileChecks(t *testing.T) {
	h := newHarness(t)
	s := h.verifiedUser("regions@example.com")

	r := h.do("GET", "/api/v1/regions", s.access, nil)
	if r.Status != 200 {
		t.Fatalf("regions: %d %v", r.Status, r.Body)
	}
	regs := list(r.data()["regions"])
	if len(regs) != 7 || len(list(r.data()["currencies"])) != 7 {
		t.Fatalf("want 7 regions and 7 currencies, got %d / %d", len(regs), len(list(r.data()["currencies"])))
	}
	first := obj(regs[0])
	if first["country_code"] != "NG" || first["default_currency"] != "NGN" || first["status"] != "active" || first["food_coverage"] != "curated" {
		t.Fatalf("NG first: %v", first)
	}
	for _, x := range regs {
		if obj(x)["country_code"] == "US" && (obj(x)["measurement_system"] != "imperial" || obj(x)["date_format"] != "MM/DD/YYYY") {
			t.Fatalf("US defaults: %v", x)
		}
	}

	// A user can move to a supported country and currency, but not an unsupported one.
	personal := map[string]any{"full_name": "Kofi Mensah", "country_code": "GH", "language": "en-GH", "weight_unit": "kg", "height_unit": "cm"}
	if r := h.do("PATCH", "/api/v1/profile/personal", s.access, personal); r.Status != 200 {
		t.Fatalf("GH: %d %v", r.Status, r.Body)
	}
	if r := h.do("PATCH", "/api/v1/profile/budget", s.access, map[string]any{"currency": "GHS"}); r.Status != 200 {
		t.Fatalf("GHS: %d %v", r.Status, r.Body)
	}
	personal["country_code"] = "FR"
	if r := h.do("PATCH", "/api/v1/profile/personal", s.access, personal); r.Status != 422 || details(r)["country_code"] == nil {
		t.Fatalf("FR should fail: %d %v", r.Status, r.Body)
	}
	if r := h.do("PATCH", "/api/v1/profile/budget", s.access, map[string]any{"currency": "EUR"}); r.Status != 422 || details(r)["currency"] == nil {
		t.Fatalf("EUR should fail: %d %v", r.Status, r.Body)
	}

	// Display settings: volume unit and a date format override.
	if r := h.do("PATCH", "/api/v1/profile", s.access, map[string]any{"theme": "system", "volume_unit": "fl_oz", "date_format": "YYYY-MM-DD"}); r.Status != 200 ||
		r.data()["profile"].(map[string]any)["volume_unit"] != "fl_oz" {
		t.Fatalf("settings: %d %v", r.Status, r.Body)
	}
	if r := h.do("PATCH", "/api/v1/profile", s.access, map[string]any{"volume_unit": "cups"}); r.Status != 422 {
		t.Fatalf("bad volume unit: %d", r.Status)
	}

	// Admin endpoints need the admin role.
	if r := h.do("PATCH", "/api/v1/admin/regions/KE", s.access, map[string]any{"status": "active"}); r.Status != 403 {
		t.Fatalf("non-admin: %d", r.Status)
	}
	a := h.verifiedUser("region-admin@example.com")
	h.execFn(`UPDATE users SET role = 'admin' WHERE id = $1`, a.userID)

	if r := h.do("PATCH", "/api/v1/admin/regions/KE", a.access, map[string]any{"status": "active", "supported_languages": []string{"en-KE", "sw-KE"}}); r.Status != 200 ||
		r.data()["status"] != "active" {
		t.Fatalf("activate KE: %d %v", r.Status, r.Body)
	}
	if r := h.do("PATCH", "/api/v1/admin/regions/KE", a.access, map[string]any{"default_language": "fr-FR"}); r.Status != 422 {
		t.Fatalf("default language outside supported: %d", r.Status)
	}
	if r := h.do("PATCH", "/api/v1/admin/regions/KE", a.access, map[string]any{"default_timezone": "Mars/Base"}); r.Status != 422 {
		t.Fatalf("bad tz: %d", r.Status)
	}
	audit := list(h.do("GET", "/api/v1/admin/regions/KE/audit", a.access, nil).data()["entries"])
	if len(audit) != 1 || obj(obj(audit[0])["changes"])["status"] == nil {
		t.Fatalf("audit: %v", audit)
	}

	// Disabling GH hides it from users and blocks new choices, but the user who already chose it keeps it.
	if r := h.do("PATCH", "/api/v1/admin/regions/GH", a.access, map[string]any{"status": "disabled"}); r.Status != 200 {
		t.Fatalf("disable GH: %d %v", r.Status, r.Body)
	}
	if n := len(list(h.do("GET", "/api/v1/regions", s.access, nil).data()["regions"])); n != 6 {
		t.Fatalf("user list after disabling GH: %d", n)
	}
	if n := len(list(h.do("GET", "/api/v1/admin/regions", a.access, nil).data()["regions"])); n != 7 {
		t.Fatalf("admin list: %d", n)
	}
	if p := h.do("GET", "/api/v1/profile", s.access, nil).data(); p["country_code"] != "GH" {
		t.Fatalf("existing GH profile changed: %v", p["country_code"])
	}
	other := h.verifiedUser("ghana2@example.com")
	personal["country_code"] = "GH"
	if r := h.do("PATCH", "/api/v1/profile/personal", other.access, personal); r.Status != 422 {
		t.Fatalf("disabled GH for new user: %d", r.Status)
	}

	// GHS is now unused by any selectable region, so it can be disabled; NGN cannot.
	if r := h.do("PATCH", "/api/v1/admin/currencies/NGN", a.access, map[string]any{"enabled": false}); r.Status != 409 {
		t.Fatalf("NGN disable: %d", r.Status)
	}
	if r := h.do("PATCH", "/api/v1/admin/currencies/GHS", a.access, map[string]any{"enabled": false}); r.Status != 200 || r.data()["enabled"] != false {
		t.Fatalf("GHS disable: %d %v", r.Status, r.Body)
	}

	// The last active region cannot be disabled.
	h.do("PATCH", "/api/v1/admin/regions/KE", a.access, map[string]any{"status": "beta"})
	if r := h.do("PATCH", "/api/v1/admin/regions/NG", a.access, map[string]any{"status": "disabled"}); r.Status != 409 {
		t.Fatalf("last active: %d", r.Status)
	}
}
