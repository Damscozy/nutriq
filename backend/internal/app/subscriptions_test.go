package app_test

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/app"
	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/integrations/openai"
	"github.com/nutriq/backend/internal/subscriptions"
)

// Generated per run so no credential-like literal lives in the repository.
var webhookAuth = "wh-" + strings.ReplaceAll(uuid.NewString(), "-", "")

// grantTier gives a user a paid tier directly in the database (tests only; production changes come from
// RevenueCat).
func (h *harness) grantTier(userID, tier string, d time.Duration) {
	h.t.Helper()
	h.execFn(`UPDATE subscriptions SET tier = $2, status = 'active', expires_at = now() + $3::interval, will_renew = true
		WHERE user_id = $1`, userID, tier, fmt.Sprintf("%d seconds", int(d.Seconds())))
}

// fakeRC is a scripted RevenueCat REST API.
type fakeRC struct {
	mu        sync.Mutex
	customers map[string]*subscriptions.CustomerInfo
	err       error
	calls     []string
}

func (f *fakeRC) GetCustomer(_ context.Context, id string) (*subscriptions.CustomerInfo, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, id)
	if f.err != nil {
		return nil, f.err
	}
	if c, ok := f.customers[id]; ok {
		return c, nil
	}
	return &subscriptions.CustomerInfo{}, nil
}

func (f *fakeRC) set(id string, c *subscriptions.CustomerInfo) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.customers == nil {
		f.customers = map[string]*subscriptions.CustomerInfo{}
	}
	f.customers[id] = c
}

func activeCustomer(entitlement, product string, expires time.Time, mutate func(*subscriptions.RCSubscription)) *subscriptions.CustomerInfo {
	ci := &subscriptions.CustomerInfo{}
	now := time.Now().Add(-24 * time.Hour)
	ci.Subscriber.Entitlements = map[string]subscriptions.RCEntitlement{
		entitlement: {ExpiresDate: &expires, ProductIdentifier: product, PurchaseDate: &now},
	}
	sub := subscriptions.RCSubscription{ExpiresDate: &expires, PurchaseDate: &now, OriginalPurchaseDate: &now, PeriodType: "normal",
		Store: "app_store", StoreTransactionID: "tx-1"}
	if mutate != nil {
		mutate(&sub)
	}
	ci.Subscriber.Subscriptions = map[string]subscriptions.RCSubscription{product: sub}
	url := "https://apps.apple.com/account/subscriptions"
	ci.Subscriber.ManagementURL = &url
	return ci
}

func subHarness(t *testing.T, rc subscriptions.CustomerInfoSource, signing string) *harness {
	return newHarnessWith(t, func(d *app.Deps) {
		d.Config.RevenueCat.WebhookAuth = webhookAuth
		d.Config.RevenueCat.WebhookSigningSecret = signing
		d.Config.RevenueCat.AcceptSandbox = true
		d.RevenueCat = rc
	})
}

type rcEvent map[string]any

func purchaseEvent(userID, typ string, at time.Time, extra rcEvent) rcEvent {
	e := rcEvent{"id": uuid.NewString(), "type": typ, "app_user_id": userID, "original_app_user_id": userID,
		"product_id": "nutriq_premium_quarterly", "entitlement_ids": []string{"premium"}, "period_type": "NORMAL",
		"purchased_at_ms": at.UnixMilli(), "expiration_at_ms": at.Add(90 * 24 * time.Hour).UnixMilli(),
		"event_timestamp_ms": at.UnixMilli(), "environment": "PRODUCTION", "store": "APP_STORE",
		"transaction_id": "tx-" + uuid.NewString()[:8], "original_transaction_id": "otx-1",
		"price_in_purchased_currency": 49.99, "currency": "USD"}
	for k, v := range extra {
		e[k] = v
	}
	return e
}

func (h *harness) webhook(ev rcEvent, auth string, header map[string]string) resp {
	h.t.Helper()
	b, _ := json.Marshal(map[string]any{"api_version": "1.0", "event": ev})
	req, _ := http.NewRequest("POST", h.srv.URL+"/api/v1/webhooks/revenuecat", bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	if auth != "" {
		req.Header.Set("Authorization", auth)
	}
	for k, v := range header {
		req.Header.Set(k, v)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		h.t.Fatal(err)
	}
	defer res.Body.Close()
	out := resp{Status: res.StatusCode}
	_ = json.NewDecoder(res.Body).Decode(&out.Body)
	return out
}

func (h *harness) subStatus(token string) map[string]any {
	h.t.Helper()
	r := h.do("GET", "/api/v1/subscriptions/status", token, nil)
	if r.Status != 200 {
		h.t.Fatalf("status: %d %v", r.Status, r.Body)
	}
	return r.data()
}

func (h *harness) countRows(sql string, args ...any) int {
	h.t.Helper()
	var n int
	if err := h.pool.QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
		h.t.Fatalf("count: %v", err)
	}
	return n
}

func TestSubscriptionReadModelForFreeUser(t *testing.T) {
	h := newHarness(t)
	s := h.verifiedUser("free-sub@example.com")
	st := h.subStatus(s.access)
	if st["tier"] != "free" || st["status"] != "active" || st["has_premium_access"] != false {
		t.Fatalf("free status: %v", st)
	}
	// Nothing configured: the app must not sell.
	if b := obj(st["billing"]); b["purchases_enabled"] != false || b["sync_enabled"] != false {
		t.Fatalf("billing availability: %v", b)
	}
	off := h.do("GET", "/api/v1/subscriptions/offerings", s.access, nil).data()
	plans := list(off["plans"])
	if len(plans) != 6 || off["current_plan_code"] != "free" {
		t.Fatalf("offerings: %v", off)
	}
	recommended := 0
	for _, p := range plans {
		pm := obj(p)
		if _, hasPrice := pm["price"]; hasPrice {
			t.Fatalf("plans must not carry prices: %v", pm)
		}
		if pm["recommended"] == true {
			recommended++
		}
		// AI is not configured in this harness, so AI features are not advertised.
		for _, f := range list(pm["features"]) {
			if c := obj(f)["code"]; c == "ai_chat" || c == "nutrition_insights" {
				t.Fatalf("unavailable feature advertised: %v", f)
			}
		}
	}
	if recommended != 1 {
		t.Fatalf("recommended plans: %d", recommended)
	}
	ents := h.do("GET", "/api/v1/subscriptions/entitlements", s.access, nil).data()
	if ents["tier"] != "free" {
		t.Fatalf("entitlements: %v", ents)
	}
	for _, e := range list(ents["entitlements"]) {
		if obj(e)["granted"] == true {
			t.Fatalf("free user granted %v", e)
		}
	}
	if r := h.do("GET", "/api/v1/subscription", s.access, nil); r.Status != 200 || r.data()["tier"] != "free" {
		t.Fatalf("legacy: %d %v", r.Status, r.Body)
	}
	if r := h.do("POST", "/api/v1/subscriptions/sync", s.access, nil); r.Status != 503 || r.errCode() != "NOT_CONFIGURED" {
		t.Fatalf("sync without key: %d %v", r.Status, r.Body)
	}
	if r := h.do("GET", "/api/v1/subscriptions/history?limit=0", s.access, nil); r.Status != 422 {
		t.Fatalf("history limit: %d", r.Status)
	}
	if r := h.do("GET", "/api/v1/subscriptions/status", "", nil); r.Status != 401 {
		t.Fatalf("unauthenticated: %d", r.Status)
	}
	// Webhooks are refused (never silently accepted) when no secret is configured.
	if r := h.webhook(purchaseEvent(s.userID, "INITIAL_PURCHASE", time.Now(), nil), "anything", nil); r.Status != 503 {
		t.Fatalf("unconfigured webhook: %d %v", r.Status, r.Body)
	}
	if st := h.subStatus(s.access); st["tier"] != "free" {
		t.Fatalf("tier changed by unauthenticated webhook: %v", st)
	}
}

func TestRevenueCatWebhookLifecycle(t *testing.T) {
	h := subHarness(t, nil, "")
	s := h.verifiedUser("buyer@example.com")
	other := h.verifiedUser("other-buyer@example.com")
	t0 := time.Now().Add(-time.Hour)

	// Authentication and validation.
	ev := purchaseEvent(s.userID, "INITIAL_PURCHASE", t0, nil)
	if r := h.webhook(ev, "", nil); r.Status != 401 {
		t.Fatalf("missing auth: %d", r.Status)
	}
	if r := h.webhook(ev, "wrong-value-wrong-value", nil); r.Status != 401 {
		t.Fatalf("wrong auth: %d", r.Status)
	}
	if r := h.webhook(rcEvent{"type": "INITIAL_PURCHASE"}, webhookAuth, nil); r.Status != 422 {
		t.Fatalf("missing id: %d %v", r.Status, r.Body)
	}
	if st := h.subStatus(s.access); st["tier"] != "free" {
		t.Fatalf("rejected webhooks changed state: %v", st)
	}

	// Purchase activates premium; the transaction is stored in minor units.
	if r := h.webhook(ev, webhookAuth, nil); r.Status != 200 || r.data()["status"] != "processed" {
		t.Fatalf("purchase: %d %v", r.Status, r.Body)
	}
	st := h.subStatus(s.access)
	if st["tier"] != "premium" || st["status"] != "active" || st["has_premium_access"] != true || st["plan_code"] != "premium_quarterly" ||
		st["billing_interval"] != "quarter" || st["will_renew"] != true || st["store"] != "app_store" {
		t.Fatalf("after purchase: %v", st)
	}
	if n := h.countRows(`SELECT count(*) FROM subscription_transactions WHERE user_id = $1 AND amount_minor = 4999 AND currency = 'USD'`, s.userID); n != 1 {
		t.Fatalf("transactions: %d", n)
	}
	if st := h.subStatus(other.access); st["tier"] != "free" {
		t.Fatalf("other user affected: %v", st)
	}

	// Duplicate delivery is acknowledged without reprocessing.
	if r := h.webhook(ev, "Bearer "+webhookAuth, nil); r.Status != 200 || r.data()["status"] != "duplicate" {
		t.Fatalf("duplicate: %d %v", r.Status, r.Body)
	}
	if n := h.countRows(`SELECT count(*) FROM subscription_history WHERE user_id = $1`, s.userID); n != 1 {
		t.Fatalf("history rows after duplicate: %d", n)
	}

	// An older event delivered late does not undo newer state.
	if r := h.webhook(purchaseEvent(s.userID, "EXPIRATION", t0.Add(-time.Minute), nil), webhookAuth, nil); r.data()["status"] != "ignored" {
		t.Fatalf("stale expiration: %v", r.Body)
	}
	if st := h.subStatus(s.access); st["tier"] != "premium" {
		t.Fatalf("stale event applied: %v", st)
	}

	// Cancellation keeps access until the period ends.
	h.webhook(purchaseEvent(s.userID, "CANCELLATION", t0.Add(time.Minute), rcEvent{"cancel_reason": "UNSUBSCRIBE"}), webhookAuth, nil)
	st = h.subStatus(s.access)
	if st["status"] != "cancelled" || st["has_premium_access"] != true || st["will_renew"] != false || st["cancelled_at"] == nil {
		t.Fatalf("cancelled: %v", st)
	}
	h.webhook(purchaseEvent(s.userID, "UNCANCELLATION", t0.Add(2*time.Minute), nil), webhookAuth, nil)
	if st := h.subStatus(s.access); st["status"] != "active" || st["will_renew"] != true {
		t.Fatalf("uncancelled: %v", st)
	}

	// Billing issue with a store grace period keeps access.
	grace := time.Now().Add(3 * 24 * time.Hour).UnixMilli()
	h.webhook(purchaseEvent(s.userID, "BILLING_ISSUE", t0.Add(3*time.Minute), rcEvent{"grace_period_expiration_at_ms": grace}), webhookAuth, nil)
	if st := h.subStatus(s.access); st["status"] != "grace_period" || st["has_premium_access"] != true {
		t.Fatalf("grace: %v", st)
	}

	// Expiration drops to free.
	h.webhook(purchaseEvent(s.userID, "EXPIRATION", t0.Add(4*time.Minute), nil), webhookAuth, nil)
	if st := h.subStatus(s.access); st["tier"] != "free" || st["status"] != "expired" || st["has_premium_access"] != false {
		t.Fatalf("expired: %v", st)
	}

	// Trial, then a refund revokes access and marks the purchase refunded.
	trial := purchaseEvent(s.userID, "INITIAL_PURCHASE", t0.Add(5*time.Minute), rcEvent{"period_type": "TRIAL",
		"product_id": "nutriq_plus:monthly", "entitlement_ids": []string{"plus"}, "store": "PLAY_STORE", "transaction_id": "GPA.1"})
	h.webhook(trial, webhookAuth, nil)
	if st := h.subStatus(s.access); st["tier"] != "plus" || st["status"] != "trialing" || st["is_trial"] != true || st["plan_code"] != "plus_monthly" {
		t.Fatalf("trial: %v", st)
	}
	refund := purchaseEvent(s.userID, "CANCELLATION", t0.Add(6*time.Minute), rcEvent{"cancel_reason": "CUSTOMER_SUPPORT",
		"product_id": "nutriq_plus:monthly", "entitlement_ids": []string{"plus"}, "transaction_id": "GPA.1", "price_in_purchased_currency": -4.99})
	h.webhook(refund, webhookAuth, nil)
	if st := h.subStatus(s.access); st["tier"] != "free" || st["status"] != "revoked" {
		t.Fatalf("refund: %v", st)
	}
	if n := h.countRows(`SELECT count(*) FROM subscription_transactions WHERE provider_transaction_id = 'GPA.1' AND status = 'refunded'`); n != 1 {
		t.Fatalf("refunded transaction: %d", n)
	}

	// One email for each step above: none for the duplicate, the stale event or the change of mind.
	want := strings.Join([]string{"Your NutriQ subscription is active", "Your NutriQ subscription is cancelled", "We could not renew your NutriQ subscription",
		"Your NutriQ subscription has ended", "Your NutriQ trial has started", "Your NutriQ subscription has ended"}, "\n")
	if got := h.sent("buyer@example.com"); !strings.HasSuffix(got, want) || strings.Count(got, "subscription is active") != 1 {
		t.Fatalf("emails:\n%s", got)
	}

	// Unknown users, unknown event types and test events are stored and ignored.
	for _, e := range []rcEvent{
		purchaseEvent(uuid.NewString(), "INITIAL_PURCHASE", time.Now(), nil),
		purchaseEvent("$RCAnonymousID:abc", "INITIAL_PURCHASE", time.Now(), nil),
		{"id": uuid.NewString(), "type": "TEST", "app_user_id": "x"},
		purchaseEvent(s.userID, "INVOICE_ISSUANCE", time.Now(), nil),
	} {
		if r := h.webhook(e, webhookAuth, nil); r.Status != 200 || r.data()["status"] != "ignored" {
			t.Fatalf("ignored event %v: %d %v", e["type"], r.Status, r.Body)
		}
	}
	if n := h.countRows(`SELECT count(*) FROM subscription_webhook_events WHERE processing_status = 'ignored'`); n < 4 {
		t.Fatalf("ignored events stored: %d", n)
	}

	// History lists the user's own changes, newest first.
	hist := list(h.do("GET", "/api/v1/subscriptions/history?limit=3", s.access, nil).data()["items"])
	if len(hist) != 3 || obj(hist[0])["new_status"] != "revoked" {
		t.Fatalf("history: %v", hist)
	}
	if n := len(list(h.do("GET", "/api/v1/subscriptions/history", other.access, nil).data()["items"])); n != 0 {
		t.Fatalf("other user's history: %d", n)
	}
}

func TestRevenueCatSandboxAndSignature(t *testing.T) {
	secret := uuid.NewString()
	h := newHarnessWith(t, func(d *app.Deps) {
		d.Config.RevenueCat.WebhookSigningSecret = secret
		d.Config.RevenueCat.AcceptSandbox = false
	})
	s := h.verifiedUser("sandbox@example.com")
	ev := purchaseEvent(s.userID, "INITIAL_PURCHASE", time.Now(), rcEvent{"environment": "SANDBOX"})
	body, _ := json.Marshal(map[string]any{"api_version": "1.0", "event": ev})
	sign := func(ts int64, b []byte) string {
		m := hmac.New(sha256.New, []byte(secret))
		m.Write([]byte(strconv.FormatInt(ts, 10) + "."))
		m.Write(b)
		return fmt.Sprintf("t=%d,v1=%s", ts, hex.EncodeToString(m.Sum(nil)))
	}
	if r := h.webhook(ev, "", map[string]string{"X-RevenueCat-Webhook-Signature": sign(time.Now().Unix(), []byte("tampered"))}); r.Status != 401 {
		t.Fatalf("bad signature: %d", r.Status)
	}
	if r := h.webhook(ev, "", map[string]string{"X-RevenueCat-Webhook-Signature": sign(time.Now().Add(-time.Hour).Unix(), body)}); r.Status != 401 {
		t.Fatalf("old signature: %d", r.Status)
	}
	r := h.webhook(ev, "", map[string]string{"X-RevenueCat-Webhook-Signature": sign(time.Now().Unix(), body)})
	if r.Status != 200 || r.data()["status"] != "ignored" {
		t.Fatalf("sandbox event with sandbox disabled: %d %v", r.Status, r.Body)
	}
	if st := h.subStatus(s.access); st["tier"] != "free" {
		t.Fatalf("sandbox purchase applied: %v", st)
	}
}

func TestSubscriptionSyncRestoreAndReconcile(t *testing.T) {
	rc := &fakeRC{}
	h := subHarness(t, rc, "")
	s := h.verifiedUser("sync@example.com")
	exp := time.Now().Add(30 * 24 * time.Hour).UTC().Truncate(time.Second)

	// Sync with no purchase keeps free.
	r := h.do("POST", "/api/v1/subscriptions/sync", s.access, nil)
	if r.Status != 200 || obj(r.data()["status"])["tier"] != "free" || r.data()["changed"] != false {
		t.Fatalf("empty sync: %d %v", r.Status, r.Body)
	}
	// The server asks RevenueCat only about the authenticated user.
	if rc.calls[len(rc.calls)-1] != s.userID {
		t.Fatalf("queried %v", rc.calls)
	}

	// Restore finds an active Plus subscription with a billing issue and no grace period.
	rc.set(s.userID, activeCustomer("plus", "nutriq_plus_monthly", exp, func(sub *subscriptions.RCSubscription) {
		now := time.Now()
		sub.BillingIssuesDetectedAt = &now
	}))
	r = h.do("POST", "/api/v1/subscriptions/restore", s.access, nil)
	st := obj(r.data()["status"])
	if r.Status != 200 || r.data()["restored"] != true || st["tier"] != "plus" || st["status"] != "billing_issue" ||
		st["management_url"] == nil || st["plan_code"] != "plus_monthly" {
		t.Fatalf("restore: %d %v", r.Status, r.Body)
	}

	// Webhooks reconcile from the REST API, so even an out-of-order event lands on the current state.
	rc.set(s.userID, activeCustomer("premium", "nutriq_premium_monthly", exp, nil))
	if r := h.webhook(purchaseEvent(s.userID, "EXPIRATION", time.Now().Add(-48*time.Hour), nil), webhookAuth, nil); r.data()["status"] != "processed" {
		t.Fatalf("reconcile webhook: %v", r.Body)
	}
	if st := h.subStatus(s.access); st["tier"] != "premium" || st["status"] != "active" || st["will_renew"] != true {
		t.Fatalf("reconciled: %v", st)
	}

	// Provider outage: the event is stored as failed (still acknowledged) and the retry job completes it.
	rc.mu.Lock()
	rc.err = errors.New("boom")
	rc.mu.Unlock()
	ev := purchaseEvent(s.userID, "RENEWAL", time.Now(), nil)
	if r := h.webhook(ev, webhookAuth, nil); r.Status != 200 || r.data()["status"] != "queued_for_retry" {
		t.Fatalf("outage: %d %v", r.Status, r.Body)
	}
	if r := h.do("POST", "/api/v1/subscriptions/sync", s.access, nil); r.Status != 503 || r.errCode() != "SERVICE_UNAVAILABLE" {
		t.Fatalf("sync during outage: %d %v", r.Status, r.Body)
	}
	rc.mu.Lock()
	rc.err = nil
	rc.mu.Unlock()
	rc.set(s.userID, activeCustomer("premium", "nutriq_premium_monthly", exp, func(sub *subscriptions.RCSubscription) {
		now := time.Now()
		sub.UnsubscribeDetectedAt = &now
	}))
	h.execFn(`UPDATE subscription_webhook_events SET received_at = now() - interval '5 minutes' WHERE event_id = $1`, ev["id"])
	svc := &subscriptions.Service{Mailer: h.mail, Q: db.New(h.pool), Tx: database.PoolTx{Pool: h.pool}, Customers: rc, AcceptSandbox: true}
	if err := svc.RetryWebhooks(context.Background()); err != nil {
		t.Fatalf("retry: %v", err)
	}
	if n := h.countRows(`SELECT count(*) FROM subscription_webhook_events WHERE event_id = $1 AND processing_status = 'processed' AND attempts = 2`, ev["id"]); n != 1 {
		t.Fatalf("retried event not processed")
	}
	if st := h.subStatus(s.access); st["status"] != "cancelled" || st["has_premium_access"] != true {
		t.Fatalf("after retry: %v", st)
	}

	// Refunded purchase in RevenueCat: access revoked on the next sync.
	rc.set(s.userID, activeCustomer("premium", "nutriq_premium_monthly", time.Now().Add(-time.Hour), func(sub *subscriptions.RCSubscription) {
		now := time.Now()
		sub.RefundedAt = &now
	}))
	r = h.do("POST", "/api/v1/subscriptions/sync", s.access, nil)
	if st := obj(r.data()["status"]); st["tier"] != "free" || st["status"] != "revoked" {
		t.Fatalf("revoked sync: %v", r.Body)
	}
}

func TestStaleSubscriptionRowLosesAccess(t *testing.T) {
	h := newHarness(t)
	s := h.verifiedUser("stale@example.com")
	h.grantTier(s.userID, "premium", time.Hour)
	if st := h.subStatus(s.access); st["tier"] != "premium" {
		t.Fatalf("granted: %v", st)
	}
	// The EXPIRATION webhook never arrived, but the period ended.
	h.execFn(`UPDATE subscriptions SET expires_at = now() - interval '1 minute' WHERE user_id = $1`, s.userID)
	st := h.subStatus(s.access)
	if st["tier"] != "free" || st["status"] != "expired" || st["has_premium_access"] != false {
		t.Fatalf("stale row: %v", st)
	}
	if r := h.do("GET", "/api/v1/progress/summary?period=month", s.access, nil); r.Status != 403 || r.errCode() != "PREMIUM_REQUIRED" {
		t.Fatalf("stale access to monthly report: %d %v", r.Status, r.Body)
	}
}

func TestEntitlementEnforcement(t *testing.T) {
	h := newHarness(t)
	s := onboarded(t, h, "gate@example.com")
	today := lagosToday().Format(time.DateOnly)

	// Monthly plans need advanced_meal_plans; weekly rule-based plans stay free.
	r := h.do("POST", "/api/v1/meal-plans/generate", s.access, map[string]any{"period": "monthly", "start_date": today, "use_ai": false, "confirmed": true})
	if r.Status != 403 || r.errCode() != "PREMIUM_REQUIRED" {
		t.Fatalf("free monthly plan: %d %v", r.Status, r.Body)
	}
	if d := obj(r.Body["error"])["details"].(map[string]any); d["entitlement"] != "advanced_meal_plans" || d["required_tier"] != "plus" {
		t.Fatalf("details: %v", d)
	}
	if r := h.do("POST", "/api/v1/meal-plans/generate", s.access, map[string]any{"period": "weekly", "start_date": today, "use_ai": false, "confirmed": true}); r.Status != 201 {
		t.Fatalf("free weekly plan: %d %v", r.Status, r.Body)
	}
	// Monthly progress reports are Premium only.
	if r := h.do("GET", "/api/v1/progress/summary?period=month", s.access, nil); r.Status != 403 {
		t.Fatalf("free monthly report: %d", r.Status)
	}
	if r := h.do("GET", "/api/v1/progress/summary?period=week", s.access, nil); r.Status != 200 {
		t.Fatalf("weekly report: %d", r.Status)
	}

	h.grantTier(s.userID, "plus", time.Hour)
	if r := h.do("POST", "/api/v1/meal-plans/generate", s.access, map[string]any{"period": "monthly", "start_date": today, "use_ai": false, "confirmed": true}); r.Status != 201 {
		t.Fatalf("plus monthly plan: %d %v", r.Status, r.Body)
	}
	if r := h.do("GET", "/api/v1/progress/summary?period=month", s.access, nil); r.Status != 403 || obj(obj(r.Body["error"])["details"])["required_tier"] != "premium" {
		t.Fatalf("plus monthly report: %d %v", r.Status, r.Body)
	}
	h.grantTier(s.userID, "premium", time.Hour)
	if r := h.do("GET", "/api/v1/progress/summary?period=month", s.access, nil); r.Status != 200 {
		t.Fatalf("premium monthly report: %d %v", r.Status, r.Body)
	}
}

func TestAIMessageAllowance(t *testing.T) {
	llm := &scriptLLM{}
	h := newAIHarness(t, llm)
	s := onboarded(t, h, "quota@example.com")
	cid := h.do("POST", "/api/v1/assistant/conversations", s.access, map[string]any{}).data()["id"].(string)
	path := "/api/v1/assistant/conversations/" + cid + "/messages"
	// Five user messages today: the free allowance.
	for i := 0; i < 5; i++ {
		h.execFn(`INSERT INTO chat_messages (conversation_id, user_id, role, content, status) VALUES ($1, $2, 'user', 'hi', 'complete')`, cid, s.userID)
	}
	st := h.subStatus(s.access)
	if u := obj(obj(st["usage"])["ai_chat"]); u["used"] != float64(5) || u["limit"] != float64(5) {
		t.Fatalf("usage: %v", st["usage"])
	}
	r := h.do("POST", path, s.access, map[string]any{"client_id": uuid.NewString(), "content": "one more"})
	if r.Status != 429 || r.errCode() != "AI_LIMIT_REACHED" || obj(obj(r.Body["error"])["details"])["upgrade_tier"] != "plus" {
		t.Fatalf("limit: %d %v", r.Status, r.Body)
	}
	// Plus raises the allowance; the message goes through.
	h.grantTier(s.userID, "plus", time.Hour)
	llm.push(say("Sure."))
	if r := h.do("POST", path, s.access, map[string]any{"client_id": uuid.NewString(), "content": "one more"}); r.Status != 201 {
		t.Fatalf("plus message: %d %v", r.Status, r.Body)
	}
	if !strings.Contains(fmt.Sprint(h.subStatus(s.access)["entitlements"]), "nutrition_insights") {
		t.Fatalf("plus entitlements missing insights")
	}
}

func TestAssistantPlanToolsRespectEntitlements(t *testing.T) {
	llm := &scriptLLM{}
	h := newAIHarness(t, llm)
	s := onboarded(t, h, "chat-free@example.com")
	cid := h.do("POST", "/api/v1/assistant/conversations", s.access, map[string]any{}).data()["id"].(string)
	var toolResult string
	llm.push(
		call("generate_meal_plan", func(openai.Request) any {
			return map[string]any{"period": "weekly", "start_date": lagosToday().Format(time.DateOnly), "days": []any{}}
		}),
		func(req openai.Request) (openai.Response, error) {
			toolResult = req.Messages[len(req.Messages)-1].Content
			return say("That needs Plus.")(req)
		},
	)
	r := h.do("POST", "/api/v1/assistant/conversations/"+cid+"/messages", s.access, map[string]any{"client_id": uuid.NewString(), "content": "Build me a plan"})
	if r.Status != 201 || !strings.Contains(toolResult, "does not include AI-built meal plans") {
		t.Fatalf("free plan tool: %d %q", r.Status, toolResult)
	}
	if n := len(list(h.do("GET", "/api/v1/meal-plans", s.access, nil).Body["data"])); n != 0 {
		t.Fatalf("plan created for free user: %d", n)
	}
}
