package subscriptions

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"testing"
	"time"

	"github.com/nutriq/backend/internal/database/db"
)

func sp(s string) *string { return &s }

func testCatalogue() *catalogue {
	c := &catalogue{tiers: map[string]db.SubscriptionTier{
		"free": {Code: "free", Name: "Free", Rank: 0}, "plus": {Code: "plus", Name: "Plus", Rank: 1, RcEntitlementID: sp("plus")},
		"premium": {Code: "premium", Name: "Premium", Rank: 2, RcEntitlementID: sp("premium")},
	}, byRCEnt: map[string]string{"plus": "plus", "premium": "premium"}}
	c.plans = []db.SubscriptionPlan{
		{Code: "plus_monthly", Tier: "plus", BillingInterval: "month", IosProductID: sp("nutriq_plus_monthly"), AndroidProductID: sp("nutriq_plus:monthly")},
		{Code: "plus_yearly", Tier: "plus", BillingInterval: "year", IosProductID: sp("nutriq_plus_yearly"), AndroidProductID: sp("nutriq_plus:yearly")},
		{Code: "premium_monthly", Tier: "premium", BillingInterval: "month", IosProductID: sp("nutriq_premium_monthly"), AndroidProductID: sp("nutriq_premium:monthly")},
		{Code: "premium_quarterly", Tier: "premium", BillingInterval: "quarter", IosProductID: sp("nutriq_premium_quarterly"), AndroidProductID: sp("nutriq_premium:quarterly")},
		{Code: "solo", Tier: "plus", BillingInterval: "month", AndroidProductID: sp("nutriq_solo:monthly")},
	}
	return c
}

func TestVerifySignature(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	body := []byte(`{"event":{"id":"1"}}`)
	key := fmt.Sprintf("k-%d", now.UnixNano())
	sign := func(ts int64, secret string, b []byte) string {
		m := hmac.New(sha256.New, []byte(secret))
		fmt.Fprintf(m, "%d.", ts)
		m.Write(b)
		return fmt.Sprintf("t=%d,v1=%s", ts, hex.EncodeToString(m.Sum(nil)))
	}
	cases := []struct {
		name   string
		header string
		want   bool
	}{
		{"valid", sign(now.Unix(), key, body), true},
		{"valid with rotated second signature", sign(now.Unix(), key, body) + ",v1=00", true},
		{"wrong secret", sign(now.Unix(), key+"x", body), false},
		{"tampered body", sign(now.Unix(), key, []byte("{}")), false},
		{"too old", sign(now.Add(-10*time.Minute).Unix(), key, body), false},
		{"from the future", sign(now.Add(10*time.Minute).Unix(), key, body), false},
		{"missing timestamp", "v1=abcd", false},
		{"empty", "", false},
	}
	for _, c := range cases {
		if got := VerifySignature(c.header, body, key, now, 5*time.Minute); got != c.want {
			t.Errorf("%s: got %v", c.name, got)
		}
	}
}

func TestToMinor(t *testing.T) {
	cases := []struct {
		amt  float64
		cur  string
		want int64
	}{{9.99, "USD", 999}, {4999.5, "NGN", 499950}, {1200, "JPY", 1200}, {1.234, "KWD", 1234}, {-4.99, "EUR", -499}, {0.1 + 0.2, "USD", 30}}
	for _, c := range cases {
		if got := toMinor(c.amt, c.cur); got != c.want {
			t.Errorf("toMinor(%v, %s) = %d, want %d", c.amt, c.cur, got, c.want)
		}
	}
}

func TestPlanForProduct(t *testing.T) {
	c := testCatalogue()
	for product, want := range map[string]string{
		"nutriq_plus_monthly": "plus_monthly",
		"nutriq_plus:yearly":  "plus_yearly",
		"nutriq_solo":         "solo", // bare Android id with a single base plan
		"nutriq_plus":         "",     // ambiguous: two base plans
		"unknown":             "",
		productKey("nutriq_premium", sp("monthly")): "premium_monthly",
	} {
		p, ok := c.planForProduct(product)
		if (want == "") == ok || (ok && p.Code != want) {
			t.Errorf("%s: got %q %v, want %q", product, p.Code, ok, want)
		}
	}
}

func TestEffectiveTier(t *testing.T) {
	now := time.Now()
	past, future := now.Add(-time.Minute), now.Add(time.Hour)
	cases := []struct {
		name string
		sub  db.Subscription
		want string
	}{
		{"free", db.Subscription{Tier: "free", Status: "active"}, "free"},
		{"active", db.Subscription{Tier: "plus", Status: "active", ExpiresAt: &future}, "plus"},
		{"lifetime", db.Subscription{Tier: "premium", Status: "active"}, "premium"},
		{"cancelled before period end", db.Subscription{Tier: "plus", Status: "cancelled", ExpiresAt: &future}, "plus"},
		{"stale active row", db.Subscription{Tier: "plus", Status: "active", ExpiresAt: &past}, "free"},
		{"grace period", db.Subscription{Tier: "plus", Status: "grace_period", ExpiresAt: &past, GracePeriodExpiresAt: &future}, "plus"},
		{"grace ended", db.Subscription{Tier: "plus", Status: "grace_period", ExpiresAt: &past, GracePeriodExpiresAt: &past}, "free"},
		{"revoked", db.Subscription{Tier: "plus", Status: "revoked", ExpiresAt: &future}, "free"},
		{"expired", db.Subscription{Tier: "plus", Status: "expired", ExpiresAt: &future}, "free"},
	}
	for _, c := range cases {
		if got := EffectiveTier(c.sub, now); got != c.want {
			t.Errorf("%s: got %s want %s", c.name, got, c.want)
		}
	}
}

func TestDeriveFromCustomer(t *testing.T) {
	c := testCatalogue()
	now := time.Now()
	future, past := now.Add(24*time.Hour), now.Add(-time.Hour)
	prev := db.Subscription{Tier: "free", Status: "active"}
	ci := func(ents map[string]RCEntitlement, subs map[string]RCSubscription) *CustomerInfo {
		x := &CustomerInfo{}
		x.Subscriber.Entitlements, x.Subscriber.Subscriptions = ents, subs
		return x
	}

	// Highest active tier wins; Play product ids are combined with the base plan.
	got := deriveFromCustomer(c, ci(map[string]RCEntitlement{
		"plus":    {ExpiresDate: &future, ProductIdentifier: "nutriq_plus_monthly"},
		"premium": {ExpiresDate: &future, ProductIdentifier: "nutriq_premium", ProductPlanIdentifier: sp("monthly")},
	}, map[string]RCSubscription{
		"nutriq_plus_monthly": {ExpiresDate: &future, PeriodType: "normal", Store: "app_store"},
		"nutriq_premium":      {ExpiresDate: &future, PeriodType: "trial", Store: "play_store", ProductPlanIdentifier: sp("monthly")},
	}), now, prev, true)
	if got.Tier != "premium" || got.Status != StatusTrialing || *got.PlanCode != "premium_monthly" || *got.Provider != "play_store" || !got.WillRenew {
		t.Fatalf("premium trial: %+v", got)
	}

	// Sandbox purchases are ignored when sandbox is disabled.
	sandbox := ci(map[string]RCEntitlement{"plus": {ExpiresDate: &future, ProductIdentifier: "nutriq_plus_monthly"}},
		map[string]RCSubscription{"nutriq_plus_monthly": {ExpiresDate: &future, IsSandbox: true, Store: "app_store"}})
	if got := deriveFromCustomer(c, sandbox, now, prev, false); got.Tier != "free" {
		t.Fatalf("sandbox applied: %+v", got)
	}
	if got := deriveFromCustomer(c, sandbox, now, prev, true); got.Tier != "plus" || *got.Environment != "sandbox" {
		t.Fatalf("sandbox accepted: %+v", got)
	}

	// RevenueCat's Test Store uses the iOS product ids and is always sandbox.
	practice := ci(map[string]RCEntitlement{"premium": {ExpiresDate: &future, ProductIdentifier: "nutriq_premium_quarterly"}},
		map[string]RCSubscription{"nutriq_premium_quarterly": {ExpiresDate: &future, IsSandbox: true, Store: "test_store"}})
	if got := deriveFromCustomer(c, practice, now, prev, true); got.Tier != "premium" || *got.PlanCode != "premium_quarterly" || *got.Provider != "other" {
		t.Fatalf("test store: %+v", got)
	}
	if got := deriveFromCustomer(c, practice, now, prev, false); got.Tier != "free" {
		t.Fatalf("test store applied with sandbox off: %+v", got)
	}

	// Expired subscription is reported as expired; no purchases at all resets to the free plan.
	exp := deriveFromCustomer(c, ci(map[string]RCEntitlement{"plus": {ExpiresDate: &past, ProductIdentifier: "nutriq_plus_yearly"}},
		map[string]RCSubscription{"nutriq_plus_yearly": {ExpiresDate: &past, Store: "app_store"}}), now, prev, true)
	if exp.Tier != "free" || exp.Status != StatusExpired || *exp.PlanCode != "plus_yearly" || exp.WillRenew {
		t.Fatalf("expired: %+v", exp)
	}
	paid := db.Subscription{Tier: "plus", Status: "active", PlanCode: sp("plus_yearly"), ExpiresAt: &future}
	if got := deriveFromCustomer(c, ci(nil, nil), now, paid, true); got.Tier != "free" || got.Status != StatusActive || got.PlanCode != nil || got.ExpiresAt != nil {
		t.Fatalf("no purchases: %+v", got)
	}

	// Billing issue with grace keeps the tier; without grace it is billing_issue; unsubscribe is cancelled.
	for name, tc := range map[string]struct {
		sub  RCSubscription
		ent  RCEntitlement
		want string
	}{
		"grace":         {RCSubscription{ExpiresDate: &past, BillingIssuesDetectedAt: &past, GracePeriodExpiresDate: &future}, RCEntitlement{ExpiresDate: &past, GracePeriodExpiresDate: &future}, StatusGracePeriod},
		"billing issue": {RCSubscription{ExpiresDate: &future, BillingIssuesDetectedAt: &past}, RCEntitlement{ExpiresDate: &future}, StatusBillingIssue},
		"cancelled":     {RCSubscription{ExpiresDate: &future, UnsubscribeDetectedAt: &past}, RCEntitlement{ExpiresDate: &future}, StatusCancelled},
	} {
		tc.ent.ProductIdentifier = "nutriq_plus_monthly"
		got := deriveFromCustomer(c, ci(map[string]RCEntitlement{"plus": tc.ent}, map[string]RCSubscription{"nutriq_plus_monthly": tc.sub}), now, prev, true)
		if got.Tier != "plus" || got.Status != tc.want {
			t.Errorf("%s: %s/%s", name, got.Tier, got.Status)
		}
		if name == "cancelled" && got.WillRenew {
			t.Errorf("cancelled will renew")
		}
	}

	// Promotional grant without a store subscription.
	promo := deriveFromCustomer(c, ci(map[string]RCEntitlement{"premium": {ExpiresDate: &future, ProductIdentifier: "rc_promo_premium_monthly"}}, nil), now, prev, true)
	if promo.Tier != "premium" || *promo.Provider != "promotional" || promo.WillRenew {
		t.Fatalf("promo: %+v", promo)
	}
}

func TestValidateEvent(t *testing.T) {
	ok := WebhookPayload{Event: WebhookEvent{ID: "e1", Type: "RENEWAL", EventTimestampMs: 1}}
	if err := ValidateEvent(ok); err != nil {
		t.Fatal(err)
	}
	if err := ValidateEvent(WebhookPayload{Event: WebhookEvent{ID: "e1", Type: "TEST"}}); err != nil {
		t.Fatalf("test event: %v", err)
	}
	for _, bad := range []WebhookEvent{{Type: "RENEWAL", EventTimestampMs: 1}, {ID: "x", EventTimestampMs: 1}, {ID: "x", Type: "RENEWAL"}} {
		if ValidateEvent(WebhookPayload{Event: bad}) == nil {
			t.Errorf("accepted %+v", bad)
		}
	}
}
