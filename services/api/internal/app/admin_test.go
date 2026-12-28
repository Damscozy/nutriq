package app_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/nutriq/backend/internal/app"
	"github.com/nutriq/backend/internal/revenuecat"
)

// fakeStore is a small RevenueCat API v2 server: the Test Store and an approved App Store product are connected,
// Google Play is not.
type fakeStore struct {
	mu      sync.Mutex
	prices  map[string]int64 // product -> micros
	plan    map[string]any
	desired []map[string]any
	applied int
	blocker bool
	fail    map[string]int // path suffix -> status
}

func (f *fakeStore) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := func(status int, v any) {
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(v)
	}
	path := strings.TrimPrefix(r.URL.Path, "/projects/proj1")
	for suffix, status := range f.fail {
		if strings.HasSuffix(path, suffix) {
			out(status, map[string]any{"type": "test_error", "message": "test says no"})
			return
		}
	}
	switch {
	case path == "/apps":
		out(200, map[string]any{"items": []any{
			map[string]any{"id": "test", "type": "test_store"},
			map[string]any{"id": "ios", "type": "app_store", "app_store": map[string]any{"app_store_connect_api_key_configured": true}},
			map[string]any{"id": "android", "type": "play_store", "play_store": map[string]any{"play_service_account_credentials_configured": false}}}})
	case path == "/products" && r.URL.Query().Get("starting_after") == "":
		next := "/more"
		out(200, map[string]any{"next_page": next, "items": []any{
			map[string]any{"id": "t1", "app_id": "test", "store_identifier": "nutriq_plus_monthly", "state": "active"},
			map[string]any{"id": "other", "app_id": "test", "store_identifier": "weekly", "state": "active"}}})
	case path == "/products":
		out(200, map[string]any{"items": []any{map[string]any{"id": "i1", "app_id": "ios", "store_identifier": "nutriq_plus_monthly", "state": "active"}}})
	case path == "/products/t1/store_state":
		out(200, map[string]any{"product_id": "t1", "store": "test_store", "store_status": map[string]any{"status": "ok"},
			"common": map[string]any{"pricing": map[string]any{"currency_prices": map[string]any{"USD": map[string]any{"amount_micros": f.prices["t1"]}}}}})
	case path == "/products/i1/store_state":
		out(200, map[string]any{"product_id": "i1", "store": "app_store", "store_status": map[string]any{"status": "ok", "raw_store_status": "APPROVED"},
			"common": map[string]any{"pricing": map[string]any{"territory_prices": map[string]any{"NG": map[string]any{"amount_micros": 2000000000, "currency": "NGN"}}}}})
	case path == "/store_state/plans":
		var in struct {
			Desired []map[string]any `json:"desired_states"`
		}
		_ = json.NewDecoder(r.Body).Decode(&in)
		f.desired = in.Desired
		f.plan = map[string]any{"id": "p" + time.Now().Format("150405.000000000"), "status": "draft"}
		out(201, f.plan)
	case strings.HasSuffix(path, "/actions/plan"):
		warnings := []any{}
		if f.blocker {
			warnings = append(warnings, map[string]any{"severity": "blocker", "field": "x", "message": "missing"})
		}
		f.plan["status"], f.plan["actions"] = "planned", []string{"apply", "discard"}
		f.plan["plan_items"] = []any{map[string]any{"product_id": "t1", "store_identifier": "nutriq_plus_monthly", "action": "modify", "warnings": warnings,
			"diff": []any{map[string]any{"field": "common.pricing.currency_prices.USD.amount_micros", "from_value": f.prices["t1"], "to_value": 2500000}}}}
		out(202, f.plan)
	case strings.HasSuffix(path, "/actions/apply"):
		f.applied++
		f.prices["t1"] = 2500000
		f.plan["status"], f.plan["actions"] = "applied", []string{}
		out(202, map[string]any{"id": f.plan["id"], "status": "apply_queued"})
	case strings.HasSuffix(path, "/actions/discard"):
		f.plan["status"], f.plan["actions"] = "discarded", []string{}
		out(200, f.plan)
	default:
		out(200, f.plan)
	}
}

func adminHarness(t *testing.T) (*harness, *fakeStore, session) {
	store := &fakeStore{prices: map[string]int64{"t1": 2000000}, fail: map[string]int{}}
	srv := httptest.NewServer(store)
	t.Cleanup(srv.Close)
	h := newHarnessWith(t, func(d *app.Deps) { d.Prices = revenuecat.New(srv.URL, "k", "proj1") })
	a := h.verifiedUser("boss@example.com")
	h.execFn(`UPDATE users SET role = 'admin' WHERE id = $1`, a.userID)
	return h, store, a
}

func TestAdminPriceChanges(t *testing.T) {
	h, store, a := adminHarness(t)
	const base = "/api/v1/admin/price-changes"
	r := h.do("GET", "/api/v1/admin/prices?store=test_store", a.access, nil)
	products := list(r.data()["products"])
	if r.Status != 200 || len(products) != 1 || obj(products[0])["plan_code"] != "plus_monthly" {
		t.Fatalf("only products behind a plan are listed: %d %v", r.Status, r.Body)
	}
	if p := obj(list(obj(products[0])["prices"])[0]); p["amount_micros"] != 2000000.0 || p["currency"] != "USD" {
		t.Fatalf("price: %v", p)
	}
	if n := len(list(h.do("GET", "/api/v1/admin/prices?store=play_store", a.access, nil).data()["products"])); n != 0 {
		t.Fatalf("an unconnected store lists nothing, got %d", n)
	}

	item := func(product, region, currency, amount string) map[string]any {
		return map[string]any{"product_id": product, "region": region, "currency": currency, "amount": amount}
	}
	req := func(store string, extra map[string]any, items ...map[string]any) map[string]any {
		m := map[string]any{"store": store, "reason": "New year price", "items": items}
		for k, v := range extra {
			m[k] = v
		}
		return m
	}
	for name, bad := range map[string]map[string]any{
		"zero":            req("test_store", nil, item("t1", "", "USD", "0")),
		"three decimals":  req("test_store", nil, item("t1", "", "USD", "1.999")),
		"negative":        req("test_store", nil, item("t1", "", "USD", "-2")),
		"twice":           req("test_store", nil, item("t1", "", "USD", "2"), item("t1", "", "USD", "3")),
		"not our plan":    req("test_store", nil, item("other", "", "USD", "2")),
		"wrong currency":  req("app_store", map[string]any{"start_date": "2099-01-01"}, item("i1", "NG", "USD", "2")),
		"no date":         req("app_store", nil, item("i1", "NG", "NGN", "2500")),
		"date in past":    req("app_store", map[string]any{"start_date": "2020-01-01"}, item("i1", "NG", "NGN", "2500")),
		"no reason":       {"store": "test_store", "items": []any{item("t1", "", "USD", "2")}},
		"no items at all": req("test_store", nil),
	} {
		if r := h.do("POST", base, a.access, bad); r.Status != 422 {
			t.Errorf("%s: %d %v", name, r.Status, r.Body)
		}
	}
	if store.plan != nil {
		t.Fatal("an invalid request must not reach RevenueCat")
	}
	if r := h.do("POST", base, a.access, req("play_store", nil, item("x", "NG", "NGN", "2"))); r.Status != 409 {
		t.Fatalf("unconnected store: %d", r.Status)
	}

	// Request, review, apply.
	r = h.do("POST", base, a.access, req("test_store", nil, item("t1", "", "USD", "2.50")))
	if r.Status != 200 {
		t.Fatalf("create: %d %v", r.Status, r.Body)
	}
	id := r.data()["id"].(string)
	if got, _ := json.Marshal(store.desired); string(got) != `[{"common":{"pricing":{"currency_prices":{"USD":{"amount_micros":2500000}}}},"product_id":"t1","store":"test_store"}]` {
		t.Fatalf("desired state: %s", got)
	}
	if store.applied != 0 {
		t.Fatal("creating must not apply")
	}
	if r := h.do("POST", base, a.access, req("test_store", nil, item("t1", "", "USD", "3"))); r.Status != 409 {
		t.Fatalf("second open change: %d", r.Status)
	}
	pc := h.do("GET", base+"/"+id, a.access, nil).data()
	if pc["status"] != "ready" {
		t.Fatalf("status: %v", pc)
	}
	if r := h.do("POST", base+"/"+id+"/apply", a.access, map[string]any{"review_hash": "stale"}); r.Status != 409 || store.applied != 0 {
		t.Fatalf("stale review: %d", r.Status)
	}
	// RevenueCat refuses: nothing happened and it can be tried again.
	store.fail["/actions/apply"] = 422
	if r := h.do("POST", base+"/"+id+"/apply", a.access, map[string]any{"review_hash": pc["review_hash"]}); r.Status != 409 {
		t.Fatalf("refused apply: %d %v", r.Status, r.Body)
	}
	delete(store.fail, "/actions/apply")
	if r := h.do("POST", base+"/"+id+"/apply", a.access, map[string]any{"review_hash": pc["review_hash"]}); r.Status != 200 {
		t.Fatalf("apply: %d %v", r.Status, r.Body)
	}
	if pc = h.do("GET", base+"/"+id, a.access, nil).data(); pc["status"] != "applied" || pc["applied_by"] != a.userID || store.applied != 1 {
		t.Fatalf("applied: %v", pc)
	}
	if r := h.do("POST", base+"/"+id+"/apply", a.access, map[string]any{"review_hash": pc["review_hash"]}); r.Status != 409 || store.applied != 1 {
		t.Fatalf("applying twice: %d", r.Status)
	}
	actions := ""
	for _, e := range list(h.do("GET", "/api/v1/admin/audit?area=price_change&key="+id, a.access, nil).data()["items"]) {
		actions += obj(e)["action"].(string) + " "
		if obj(e)["actor_email"] != "boss@example.com" {
			t.Errorf("actor: %v", e)
		}
	}
	if actions != "applied apply_confirmed apply_confirmed requested " {
		t.Fatalf("audit trail: %q", actions)
	}

	// A big jump needs an explicit yes; a blocked change cannot be applied; discarding frees the way.
	r = h.do("POST", base, a.access, req("test_store", nil, item("t1", "", "USD", "25")))
	id = r.data()["id"].(string)
	pc = h.do("GET", base+"/"+id, a.access, nil).data()
	if r := h.do("POST", base+"/"+id+"/apply", a.access, map[string]any{"review_hash": pc["review_hash"]}); r.Status != 422 || store.applied != 1 {
		t.Fatalf("large change: %d", r.Status)
	}
	if r := h.do("POST", base+"/"+id+"/discard", a.access, nil); r.data()["status"] != "discarded" {
		t.Fatalf("discard: %v", r.Body)
	}
	store.blocker = true
	id = h.do("POST", base, a.access, req("test_store", nil, item("t1", "", "USD", "2.60"))).data()["id"].(string)
	pc = h.do("GET", base+"/"+id, a.access, nil).data()
	if r := h.do("POST", base+"/"+id+"/apply", a.access, map[string]any{"review_hash": pc["review_hash"]}); pc["status"] != "blocked" || r.Status != 409 {
		t.Fatalf("blocked: %v %d", pc["status"], r.Status)
	}
	h.do("POST", base+"/"+id+"/discard", a.access, nil)
	store.blocker = false

	// App Store: dated, and current subscribers keep their price unless asked otherwise.
	r = h.do("POST", base, a.access, req("app_store", map[string]any{"start_date": "2099-01-01", "match_other_countries": true}, item("i1", "ng", "NGN", "2500")))
	want := `[{"common":{"pricing":{"equalize_product_prices":{"base_territory":"NG"},"territory_prices":{"NG":{"amount_micros":2500000000,"currency":"NGN","start_date":"2099-01-01"}}}},"product_id":"i1","store":"app_store","store_state":{"preserve_current_subscription_price":true}}]`
	if got, _ := json.Marshal(store.desired); r.Status != 200 || string(got) != want {
		t.Fatalf("app store: %d %s", r.Status, got)
	}
	h.do("POST", base+"/"+r.data()["id"].(string)+"/discard", a.access, nil)

	// RevenueCat has another plan open: the request is recorded as failed and does not block the next one.
	store.fail["/store_state/plans"] = 423
	if r := h.do("POST", base, a.access, req("test_store", nil, item("t1", "", "USD", "2.60"))); r.Status != 409 {
		t.Fatalf("locked: %d", r.Status)
	}
	delete(store.fail, "/store_state/plans")
	r = h.do("POST", base, a.access, req("test_store", nil, item("t1", "", "USD", "2.60")))
	if r.Status != 200 {
		t.Fatalf("after a failure: %d %v", r.Status, r.Body)
	}
	// A plan that RevenueCat no longer has does not stay open here.
	gone := "/store_state/plans/" + store.plan["id"].(string)
	store.fail[gone] = 404
	if pc := h.do("GET", base+"/"+r.data()["id"].(string), a.access, nil).data(); pc["status"] != "expired" {
		t.Fatalf("missing plan: %v", pc["status"])
	}
}

func TestAdminRolesPeopleAndPlans(t *testing.T) {
	h, _, a := adminHarness(t)
	u := h.verifiedUser("ada_1@example.com")
	other := h.verifiedUser("adab1@example.com")

	// Roles: an ordinary user sees nothing, an analyst only who they are.
	paths := []string{"/overview", "/audit", "/users", "/users/" + a.userID, "/plans", "/revenue", "/prices?store=test_store", "/price-changes"}
	for _, p := range append(paths, "/me") {
		if r := h.do("GET", "/api/v1/admin"+p, u.access, nil); r.Status != 403 {
			t.Errorf("user %s: %d", p, r.Status)
		}
		if r := h.do("GET", "/api/v1/admin"+p, a.access, nil); r.Status != 200 {
			t.Errorf("admin %s: %d %v", p, r.Status, r.Body)
		}
	}
	access := func(id string, body map[string]any) resp {
		return h.do("PATCH", "/api/v1/admin/users/"+id, a.access, body)
	}
	if r := access(other.userID, map[string]any{"role": "analyst", "reason": "reads reports"}); r.Status != 204 {
		t.Fatalf("grant: %d %v", r.Status, r.Body)
	}
	for _, p := range paths {
		if r := h.do("GET", "/api/v1/admin"+p, other.access, nil); r.Status != 403 {
			t.Errorf("analyst %s: %d", p, r.Status)
		}
	}
	if r := h.do("GET", "/api/v1/admin/me", other.access, nil); r.data()["role"] != "analyst" {
		t.Fatalf("me: %v", r.Body)
	}

	// Guard rails on access.
	if r := access(a.userID, map[string]any{"role": "user", "reason": "bye"}); r.Status != 409 {
		t.Fatalf("own role: %d", r.Status)
	}
	if r := access(other.userID, map[string]any{"status": "suspended", "reason": "test"}); r.Status != 409 {
		t.Fatalf("suspend staff: %d", r.Status)
	}
	if r := access(u.userID, map[string]any{"status": "suspended"}); r.Status != 422 {
		t.Fatalf("no reason: %d", r.Status)
	}
	if r := access(u.userID, map[string]any{"status": "suspended", "reason": "abuse"}); r.Status != 204 {
		t.Fatalf("suspend: %d", r.Status)
	}
	if r := h.do("GET", "/api/v1/subscriptions/offerings", u.access, nil); r.errCode() != "ACCOUNT_DISABLED" {
		t.Fatalf("suspended user: %d %s", r.Status, r.errCode())
	}
	access(u.userID, map[string]any{"status": "active", "reason": "resolved"})

	// Search treats _ as a letter; pages do not overlap.
	if items := list(h.do("GET", "/api/v1/admin/users?q=ada_1", a.access, nil).data()["items"]); len(items) != 1 {
		t.Fatalf("search: %v", items)
	}
	p1 := h.do("GET", "/api/v1/admin/users?limit=2", a.access, nil).data()
	p2 := h.do("GET", "/api/v1/admin/users?limit=2&before="+p1["next_before"].(string)+"&before_id="+p1["next_before_id"].(string), a.access, nil).data()
	if len(list(p1["items"])) != 2 || len(list(p2["items"])) != 1 || p2["next_before"] != nil {
		t.Fatalf("pages: %v %v", p1, p2)
	}
	h.grantTier(u.userID, "premium", time.Hour)
	if items := list(h.do("GET", "/api/v1/admin/users?paid=true", a.access, nil).data()["items"]); len(items) != 1 || obj(items[0])["tier"] != "premium" {
		t.Fatalf("paid: %v", items)
	}
	if d := h.do("GET", "/api/v1/admin/users/"+u.userID, a.access, nil).data(); obj(d["subscription"])["tier"] != "premium" {
		t.Fatalf("detail: %v", d)
	}

	// The suspension ended the old session for good, so they sign in again.
	u = sessionOf(t, h.login("ada_1@example.com", "password1"))

	// Plans: hiding the recommended plan removes the highlight, and only one plan is highlighted at a time.
	codes := func() (out []string) {
		for _, p := range list(h.do("GET", "/api/v1/subscriptions/offerings", u.access, nil).data()["plans"]) {
			c := obj(p)["code"].(string)
			if obj(p)["recommended"] == true {
				c += "*"
			}
			out = append(out, c)
		}
		return out
	}
	if r := h.do("PATCH", "/api/v1/admin/plans/plus_monthly", a.access, map[string]any{"recommended": true}); r.Status != 200 {
		t.Fatalf("recommend: %d %v", r.Status, r.Body)
	}
	if got := strings.Join(codes(), " "); got != "free plus_weekly plus_monthly* plus_quarterly premium_monthly premium_quarterly" {
		t.Fatalf("plans: %s", got)
	}
	h.do("PATCH", "/api/v1/admin/plans/plus_monthly", a.access, map[string]any{"is_active": false})
	if got := strings.Join(codes(), " "); got != "free plus_weekly plus_quarterly premium_monthly premium_quarterly" {
		t.Fatalf("hidden plan: %s", got)
	}
	if r := h.do("PATCH", "/api/v1/admin/plans/free", a.access, map[string]any{"is_active": false}); r.Status != 409 {
		t.Fatalf("hide free: %d", r.Status)
	}

	// Features per tier take effect at once.
	grant := func(tier, code string, body map[string]any) int {
		return h.do("PUT", "/api/v1/admin/plan-features/"+code+"/tiers/"+tier, a.access, body).Status
	}
	if grant("free", "advanced_progress_reports", map[string]any{"granted": true}) != 204 ||
		grant("free", "advanced_progress_reports", map[string]any{"granted": true, "daily_limit": 5}) != 422 ||
		grant("gold", "ai_chat", map[string]any{"granted": true}) != 404 ||
		grant("free", "ai_chat", map[string]any{"granted": true, "daily_limit": 7}) != 204 {
		t.Fatal("grants")
	}
	if n := h.count(`SELECT count(*) FROM subscription_tier_entitlements WHERE tier = 'free' AND (daily_limit = 7 OR entitlement = 'advanced_progress_reports')`); n != 2 {
		t.Fatalf("stored grants: %d", n)
	}
	if n := len(list(h.do("GET", "/api/v1/admin/audit?limit=100", a.access, nil).data()["items"])); n != 7 {
		t.Fatalf("audit entries: %d", n)
	}
}

func TestAdminFeatureSwitch(t *testing.T) {
	h, _, a := adminHarness(t)
	u := h.verifiedUser("switch@example.com")
	const path = "/api/v1/recommendations/preferences"
	if r := h.do("GET", path, u.access, nil); r.Status != 200 {
		t.Fatalf("on by default: %d", r.Status)
	}
	h.do("PATCH", "/api/v1/admin/flags/feature.recommendations", a.access, map[string]any{"enabled": false})
	if r := h.do("GET", path, u.access, nil); r.Status != 403 || r.errCode() != "FEATURE_DISABLED" {
		t.Fatalf("switched off: %d %s", r.Status, r.errCode())
	}
	if r := h.do("DELETE", path, u.access, nil); r.Status >= 400 {
		t.Fatalf("deleting stays possible: %d", r.Status)
	}
}

func TestAdminRevenue(t *testing.T) {
	h, _, a := adminHarness(t)
	u := h.verifiedUser("payer@example.com")
	add := func(tx, typ, env, cur string, amount int64, status string) {
		h.execFn(`INSERT INTO subscription_transactions (user_id, provider, provider_transaction_id, product_id, transaction_type, store, environment,
			currency, amount_minor, purchased_at, status) VALUES ($1, 'revenuecat', $2, 'nutriq_plus_monthly', $3, 'APP_STORE', $4, $5, $6, now(), $7)`,
			u.userID, tx, typ, env, cur, amount, status)
	}
	add("1", "initial_purchase", "production", "NGN", 200000, "completed")
	add("2", "renewal", "production", "NGN", 200000, "refunded")
	add("2", "refund", "production", "NGN", 200000, "completed")
	add("3", "initial_purchase", "sandbox", "USD", 200, "completed")
	got := map[string][2]float64{}
	for _, x := range list(h.do("GET", "/api/v1/admin/revenue", a.access, nil).data()["totals"]) {
		m := obj(x)
		got[m["environment"].(string)+m["currency"].(string)] = [2]float64{m["net_minor"].(float64), m["refunded_minor"].(float64)}
	}
	if len(got) != 2 || got["productionNGN"] != [2]float64{200000, 200000} || got["sandboxUSD"] != [2]float64{200, 0} {
		t.Fatalf("totals: %v", got)
	}
	if r := h.do("GET", "/api/v1/admin/revenue?from=2026-02-01&to=2026-01-01", a.access, nil); r.Status != 422 {
		t.Fatalf("reversed range: %d", r.Status)
	}
}
