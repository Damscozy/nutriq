package subscriptions

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/notifications/email"
)

const maxWebhookAttempts = 10

// Outcomes stored in subscription_webhook_events.processing_status.
const (
	outcomeProcessed = "processed"
	outcomeIgnored   = "ignored"
	outcomeFailed    = "failed"
)

// WebhookHandler receives RevenueCat webhooks at POST /api/v1/webhooks/revenuecat.
type WebhookHandler struct {
	S *Service
	// Auth is compared, in constant time, with the Authorization header configured in the RevenueCat dashboard.
	Auth string
	// SigningSecret verifies X-RevenueCat-Webhook-Signature (HMAC-SHA256 over "<t>.<body>") when set.
	SigningSecret string
	MaxSkew       time.Duration
	Now           func() time.Time
}

func (h WebhookHandler) Routes(r interface {
	Post(string, http.HandlerFunc)
}) {
	r.Post("/webhooks/revenuecat", h.receive)
}

var errWebhookUnauthorized = httpx.NewError(http.StatusUnauthorized, httpx.CodeUnauthenticated, "Invalid webhook credentials.")

func (h WebhookHandler) now() time.Time {
	if h.Now != nil {
		return h.Now()
	}
	return time.Now()
}

// Authenticate checks the Authorization header and, when configured, the HMAC signature.
func (h WebhookHandler) Authenticate(r *http.Request, body []byte) error {
	if h.Auth == "" && h.SigningSecret == "" {
		return httpx.NewError(http.StatusServiceUnavailable, httpx.CodeNotConfigured, "Webhooks are not configured on this server.")
	}
	if h.Auth != "" {
		got := r.Header.Get("Authorization")
		if subtle.ConstantTimeCompare([]byte(got), []byte(h.Auth)) != 1 &&
			subtle.ConstantTimeCompare([]byte(got), []byte("Bearer "+h.Auth)) != 1 {
			return errWebhookUnauthorized
		}
	}
	if h.SigningSecret != "" {
		skew := h.MaxSkew
		if skew <= 0 {
			skew = 5 * time.Minute
		}
		if !VerifySignature(r.Header.Get("X-RevenueCat-Webhook-Signature"), body, h.SigningSecret, h.now(), skew) {
			return errWebhookUnauthorized
		}
	}
	return nil
}

// VerifySignature checks a `t=<unix seconds>,v1=<hex hmac>` header against HMAC-SHA256(secret, "<t>.<body>").
func VerifySignature(header string, body []byte, secret string, now time.Time, maxSkew time.Duration) bool {
	var ts string
	var sigs []string
	for _, part := range strings.Split(header, ",") {
		k, v, ok := strings.Cut(strings.TrimSpace(part), "=")
		if !ok {
			continue
		}
		switch k {
		case "t":
			ts = v
		case "v1":
			sigs = append(sigs, v)
		}
	}
	sec, err := strconv.ParseInt(ts, 10, 64)
	if err != nil || len(sigs) == 0 {
		return false
	}
	if d := now.Sub(time.Unix(sec, 0)); d > maxSkew || d < -maxSkew {
		return false
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(ts + "."))
	mac.Write(body)
	want := mac.Sum(nil)
	for _, s := range sigs {
		if got, err := hex.DecodeString(s); err == nil && hmac.Equal(got, want) {
			return true
		}
	}
	return false
}

// ValidateEvent rejects payloads that cannot be stored or processed safely.
func ValidateEvent(p WebhookPayload) error {
	e := p.Event
	d := map[string]string{}
	if e.ID == "" || len(e.ID) > 200 {
		d["event.id"] = "is required"
	}
	if e.Type == "" || len(e.Type) > 64 {
		d["event.type"] = "is required"
	}
	if len(e.AppUserID) > 200 || len(e.Aliases) > 100 || len(e.TransferredFrom) > 100 || len(e.TransferredTo) > 100 {
		d["event"] = "has oversized identifiers"
	}
	if e.Type != "TEST" && e.EventTimestampMs <= 0 {
		d["event.event_timestamp_ms"] = "is required"
	}
	if len(d) > 0 {
		return httpx.Validation(d)
	}
	return nil
}

func (h WebhookHandler) receive(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 256<<10))
	if err != nil {
		httpx.Fail(w, r, httpx.BadRequest("Request body is too large."))
		return
	}
	if err := h.Authenticate(r, body); err != nil {
		slog.WarnContext(r.Context(), "revenuecat webhook rejected", "reason", httpx.AsError(err).Code)
		httpx.Fail(w, r, err)
		return
	}
	var p WebhookPayload
	if err := json.Unmarshal(body, &p); err != nil {
		httpx.Fail(w, r, httpx.BadRequest("Invalid JSON."))
		return
	}
	if err := ValidateEvent(p); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	status, err := h.S.Receive(r.Context(), p.Event, body)
	if err != nil {
		// Not stored: a non-200 makes RevenueCat retry.
		httpx.Fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"status": status})
}

// Receive stores an authenticated event once (event id is unique) and processes it. Duplicate deliveries of a
// processed event are acknowledged without reprocessing. Processing failures are kept for the retry job and still
// acknowledged, because the event is safely stored.
func (s *Service) Receive(ctx context.Context, e WebhookEvent, raw []byte) (string, error) {
	var at *time.Time
	if e.EventTimestampMs > 0 {
		t := e.eventTime()
		at = &t
	}
	row, err := s.Q.InsertWebhookEvent(ctx, db.InsertWebhookEventParams{Provider: ProviderRevenueCat, EventID: e.ID, EventType: e.Type,
		AppUserID: strp(e.AppUserID), EventAt: at, Payload: raw})
	if database.IsNotFound(err) {
		row, err = s.Q.GetWebhookEventByEventID(ctx, db.GetWebhookEventByEventIDParams{Provider: ProviderRevenueCat, EventID: e.ID})
		if err != nil {
			return "", err
		}
		if row.ProcessingStatus == outcomeProcessed || row.ProcessingStatus == outcomeIgnored {
			return "duplicate", nil
		}
	} else if err != nil {
		return "", err
	}
	pctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 20*time.Second)
	defer cancel()
	out, err := s.ProcessStoredEvent(pctx, row.ID)
	if err != nil {
		return "queued_for_retry", nil
	}
	return out, nil
}

// ProcessStoredEvent claims and processes one stored event, recording the outcome.
func (s *Service) ProcessStoredEvent(ctx context.Context, id uuid.UUID) (string, error) {
	row, err := s.Q.ClaimWebhookEvent(ctx, id)
	if database.IsNotFound(err) {
		return "duplicate", nil // already processed by another delivery
	}
	if err != nil {
		return "", err
	}
	var p WebhookPayload
	if err := json.Unmarshal(row.Payload, &p); err != nil {
		_ = s.Q.FinishWebhookEvent(ctx, db.FinishWebhookEventParams{ID: row.ID, ProcessingStatus: outcomeIgnored, ErrorMessage: ptr("invalid payload")})
		return outcomeIgnored, nil
	}
	out, note, perr := s.handleEvent(ctx, row.ID, p.Event)
	if perr != nil {
		slog.WarnContext(ctx, "revenuecat webhook processing failed", "event_type", p.Event.Type, "attempt", row.Attempts, "err", perr)
		msg := perr.Error()
		if len(msg) > 500 {
			msg = msg[:500]
		}
		_ = s.Q.FinishWebhookEvent(ctx, db.FinishWebhookEventParams{ID: row.ID, ProcessingStatus: outcomeFailed, ErrorMessage: &msg})
		return outcomeFailed, perr
	}
	if err := s.Q.FinishWebhookEvent(ctx, db.FinishWebhookEventParams{ID: row.ID, ProcessingStatus: out, ErrorMessage: strp(note)}); err != nil {
		return "", err
	}
	slog.InfoContext(ctx, "revenuecat webhook handled", "event_type", p.Event.Type, "outcome", out)
	return out, nil
}

// resolveUser finds the NutriQ user an id refers to: a user UUID (the app logs in to RevenueCat with it) or a
// RevenueCat id previously linked to a user.
func resolveUser(ctx context.Context, q *db.Queries, id string) (uuid.UUID, bool, error) {
	if id == "" {
		return uuid.Nil, false, nil
	}
	if u, err := uuid.Parse(id); err == nil {
		found, err := q.UsersExist(ctx, []uuid.UUID{u})
		if err != nil {
			return uuid.Nil, false, err
		}
		return u, len(found) == 1, nil
	}
	u, err := q.GetProviderCustomerUser(ctx, db.GetProviderCustomerUserParams{Provider: ProviderRevenueCat, ProviderCustomerID: id})
	if database.IsNotFound(err) {
		return uuid.Nil, false, nil
	}
	return u, err == nil, err
}

func resolveAny(ctx context.Context, q *db.Queries, ids ...string) (uuid.UUID, bool, error) {
	for _, id := range ids {
		u, ok, err := resolveUser(ctx, q, id)
		if err != nil || ok {
			return u, ok, err
		}
	}
	return uuid.Nil, false, nil
}

func (s *Service) handleEvent(ctx context.Context, webhookID uuid.UUID, e WebhookEvent) (string, string, error) {
	if !handledEvents[e.Type] {
		return outcomeIgnored, "event type not used", nil
	}
	if strings.EqualFold(e.Environment, "SANDBOX") && !s.AcceptSandbox {
		return outcomeIgnored, "sandbox events disabled", nil
	}
	if e.Type == "TRANSFER" {
		return s.handleTransfer(ctx, webhookID, e)
	}
	ids := append([]string{e.AppUserID, e.OriginalAppUserID}, e.Aliases...)
	uid, ok, err := resolveAny(ctx, s.Q, ids...)
	if err != nil {
		return "", "", err
	}
	if !ok {
		return outcomeIgnored, errUnknownUser.Error(), nil
	}
	at := e.eventTime()
	var ci *CustomerInfo
	if s.Customers != nil {
		if ci, err = s.Customers.GetCustomer(ctx, uid.String()); err != nil {
			return "", "", err
		}
	}
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		for _, alias := range ids {
			if alias != "" && alias != uid.String() && strings.HasPrefix(alias, "$RCAnonymousID:") {
				if err := q.UpsertProviderCustomer(ctx, db.UpsertProviderCustomerParams{UserID: uid, Provider: ProviderRevenueCat, ProviderCustomerID: alias}); err != nil {
					return err
				}
			}
		}
		if err := recordTransaction(ctx, q, uid, e); err != nil {
			return err
		}
		if ci != nil {
			_, err := s.reconcile(ctx, q, uid, ci, strings.ToLower(e.Type), "webhook", &webhookID, &at)
			return err
		}
		return s.applyEvent(ctx, q, uid, e, webhookID)
	})
	if errors.Is(err, errStaleEvent) {
		return outcomeIgnored, "older than the current state", nil
	}
	if errors.Is(err, errUnknownProduct) {
		return outcomeIgnored, "product not mapped to a plan", nil
	}
	if err != nil {
		return "", "", err
	}
	s.emailAbout(ctx, uid, e)
	return outcomeProcessed, "", nil
}

// emailAbout tells the user about a subscription event that was just applied. The state is saved by now, so a
// failure here is only logged: returning it would apply the event again.
func (s *Service) emailAbout(ctx context.Context, uid uuid.UUID, e WebhookEvent) {
	err := func() error {
		user, err := s.Q.GetUserByID(ctx, uid)
		if err != nil {
			return err
		}
		sub, err := s.row(ctx, uid)
		if err != nil {
			return err
		}
		c, err := loadCatalogue(ctx, s.Q, true, s.AIEnabled)
		if err != nil {
			return err
		}
		plan := ""
		if sub.PlanCode != nil {
			if p, ok := c.planByCode(*sub.PlanCode); ok {
				plan = p.Name
			}
		}
		var msg email.Email
		switch {
		case e.Type == "INITIAL_PURCHASE" && sub.Status == StatusTrialing:
			msg = email.TrialStarted(user.FirstName, sub.ExpiresAt)
		case e.Type == "INITIAL_PURCHASE":
			msg = email.SubscriptionStarted(user.FirstName, plan, sub.ExpiresAt)
		case e.Type == "RENEWAL":
			msg = email.SubscriptionRenewed(user.FirstName, plan, sub.ExpiresAt)
		case e.Type == "BILLING_ISSUE":
			msg = email.PaymentFailed(user.FirstName, plan)
		case e.Type == "EXPIRATION", e.Type == "CANCELLATION" && sub.Status == StatusRevoked:
			msg = email.SubscriptionEnded(user.FirstName)
		case e.Type == "CANCELLATION" && e.CancelReason != "BILLING_ERROR": // BILLING_ISSUE covers that one
			msg = email.SubscriptionCancelled(user.FirstName, plan, sub.ExpiresAt)
		default:
			return nil
		}
		return s.Mailer.Send(ctx, msg.To(user.Email))
	}()
	if err != nil {
		slog.ErrorContext(ctx, "subscription email failed", "event_type", e.Type, "err", err)
	}
}

// handleTransfer moves access between users. With the REST API every affected user is reconciled; without it,
// users the purchase left lose access and the receiving user is updated by the next purchase event or sync.
func (s *Service) handleTransfer(ctx context.Context, webhookID uuid.UUID, e WebhookEvent) (string, string, error) {
	at := e.eventTime()
	touched := 0
	for _, side := range []struct {
		ids  []string
		from bool
	}{{e.TransferredFrom, true}, {e.TransferredTo, false}} {
		for _, id := range side.ids {
			uid, ok, err := resolveUser(ctx, s.Q, id)
			if err != nil {
				return "", "", err
			}
			if !ok {
				continue
			}
			var ci *CustomerInfo
			if s.Customers != nil {
				if ci, err = s.Customers.GetCustomer(ctx, uid.String()); err != nil {
					return "", "", err
				}
			} else if !side.from {
				continue
			}
			err = s.Tx.InTx(ctx, func(q *db.Queries) error {
				if ci != nil {
					_, err := s.reconcile(ctx, q, uid, ci, "transfer", "webhook", &webhookID, &at)
					return err
				}
				prev, err := lockRow(ctx, q, uid)
				if err != nil {
					return err
				}
				next := stateFrom(prev)
				if prev.Tier != TierFree {
					next.Tier, next.Status, next.WillRenew, next.RenewsAt = TierFree, StatusExpired, false, nil
				}
				next.LastEventAt = &at
				_, err = save(ctx, q, prev, next, "transfer", "webhook", &webhookID, at, map[string]any{"direction": "out"})
				return err
			})
			if err != nil {
				return "", "", err
			}
			touched++
		}
	}
	if touched == 0 {
		return outcomeIgnored, errUnknownUser.Error(), nil
	}
	return outcomeProcessed, "", nil
}

var (
	errStaleEvent     = errors.New("stale event")
	errUnknownProduct = errors.New("unknown product")
)

// tierForEvent picks the highest tier among the event's entitlements, falling back to the product's plan.
func tierForEvent(c *catalogue, e WebhookEvent, product string) (string, *string) {
	tier := ""
	for _, id := range e.EntitlementIDs {
		if t := c.byRCEnt[id]; t != "" && (tier == "" || c.rank(t) > c.rank(tier)) {
			tier = t
		}
	}
	var planCode *string
	if p, ok := c.planForProduct(product); ok {
		planCode = &p.Code
		if tier == "" {
			tier = p.Tier
		}
	}
	return tier, planCode
}

// applyEvent updates state from the event alone (used when the REST API key is not configured). Events older
// than the last applied event are skipped, so late deliveries can't undo newer state.
func (s *Service) applyEvent(ctx context.Context, q *db.Queries, uid uuid.UUID, e WebhookEvent, webhookID uuid.UUID) error {
	c, err := loadCatalogue(ctx, q, true, s.AIEnabled)
	if err != nil {
		return err
	}
	prev, err := lockRow(ctx, q, uid)
	if err != nil {
		return err
	}
	at := e.eventTime()
	if prev.LastEventAt != nil && at.Before(*prev.LastEventAt) {
		return errStaleEvent
	}
	next := stateFrom(prev)
	next.LastEventAt = &at
	next.BillingProvider = ptr(ProviderRevenueCat)
	tier, planCode := tierForEvent(c, e, e.ProductID)
	expires := msTime(e.ExpirationAtMs)
	setPaid := func() {
		next.Tier, next.PlanCode, next.ProductID = tier, planCode, strp(e.ProductID)
		next.Provider, next.PeriodType, next.Environment = storeProvider(e.Store), normPeriod(e.PeriodType), envOf(strings.EqualFold(e.Environment, "SANDBOX"))
		next.ExpiresAt = expires
		if e.OriginalTransactionID != "" {
			next.OriginalTransactionID = &e.OriginalTransactionID
		}
	}
	switch e.Type {
	case "INITIAL_PURCHASE", "RENEWAL", "UNCANCELLATION", "SUBSCRIPTION_EXTENDED", "REFUND_REVERSED",
		"TEMPORARY_ENTITLEMENT_GRANT", "NON_RENEWING_PURCHASE":
		if tier == "" {
			return errUnknownProduct
		}
		setPaid()
		next.Status = StatusActive
		if strings.EqualFold(e.PeriodType, "TRIAL") {
			next.Status = StatusTrialing
		}
		next.WillRenew = e.Type != "NON_RENEWING_PURCHASE" && e.Type != "TEMPORARY_ENTITLEMENT_GRANT" && expires != nil
		next.CancelledAt, next.BillingIssueAt, next.RefundedAt, next.GracePeriodExpiresAt = nil, nil, nil, nil
		if e.Type == "INITIAL_PURCHASE" || next.StartedAt == nil {
			next.StartedAt = msTime(e.PurchasedAtMs)
		}
	case "PRODUCT_CHANGE":
		// Informational: the new product takes effect with its own purchase or renewal event.
		return nil
	case "CANCELLATION":
		if tier == "" {
			return errUnknownProduct
		}
		setPaid()
		next.WillRenew = false
		if e.CancelReason == "CUSTOMER_SUPPORT" {
			next.Tier, next.Status, next.RefundedAt = TierFree, StatusRevoked, &at
		} else {
			next.Status, next.CancelledAt = StatusCancelled, &at
		}
	case "BILLING_ISSUE":
		if tier == "" {
			return errUnknownProduct
		}
		setPaid()
		next.BillingIssueAt = &at
		next.GracePeriodExpiresAt = msTime(e.GracePeriodExpirationAtMs)
		next.Status = StatusBillingIssue
		if next.GracePeriodExpiresAt != nil && next.GracePeriodExpiresAt.After(s.now()) {
			next.Status = StatusGracePeriod
		}
	case "EXPIRATION":
		next.Status, next.WillRenew, next.Tier = StatusExpired, false, TierFree
		next.GracePeriodExpiresAt = nil
		if expires != nil {
			next.ExpiresAt = expires
		}
	case "SUBSCRIPTION_PAUSED":
		next.WillRenew = false
	}
	next.RenewsAt = nil
	if next.WillRenew {
		next.RenewsAt = next.ExpiresAt
	}
	_, err = save(ctx, q, prev, next, strings.ToLower(e.Type), "webhook", &webhookID, at, nil)
	return err
}

// recordTransaction stores billable events. Amounts are kept in integer minor units of the purchase currency.
func recordTransaction(ctx context.Context, q *db.Queries, uid uuid.UUID, e WebhookEvent) error {
	var typ string
	switch e.Type {
	case "INITIAL_PURCHASE":
		typ = "initial_purchase"
	case "RENEWAL":
		typ = "renewal"
	case "NON_RENEWING_PURCHASE":
		typ = "non_renewing_purchase"
	case "PRODUCT_CHANGE":
		typ = "product_change"
	case "REFUND_REVERSED":
		typ = "refund_reversed"
	case "CANCELLATION":
		if e.CancelReason != "CUSTOMER_SUPPORT" {
			return nil
		}
		typ = "refund"
	default:
		return nil
	}
	if e.TransactionID == "" || e.ProductID == "" {
		return nil
	}
	var cur *string
	var amt *int64
	if e.PriceInPurchasedCurrency != nil && len(e.Currency) == 3 {
		c := strings.ToUpper(e.Currency)
		cur, amt = &c, ptr(toMinor(*e.PriceInPurchasedCurrency, c))
	}
	meta, _ := json.Marshal(map[string]any{"period_type": e.PeriodType, "is_trial_conversion": e.IsTrialConversion})
	status := "completed"
	if typ == "refund" {
		if err := q.MarkTransactionsRefunded(ctx, db.MarkTransactionsRefundedParams{Provider: ProviderRevenueCat, ProviderTransactionID: e.TransactionID}); err != nil {
			return err
		}
	}
	err := q.InsertSubscriptionTransaction(ctx, db.InsertSubscriptionTransactionParams{UserID: uid, Provider: ProviderRevenueCat,
		ProviderTransactionID: e.TransactionID, OriginalTransactionID: strp(e.OriginalTransactionID), ProductID: e.ProductID,
		TransactionType: typ, Store: strp(e.Store), Environment: envOf(strings.EqualFold(e.Environment, "SANDBOX")), Currency: cur,
		AmountMinor: amt, PurchasedAt: msTime(e.PurchasedAtMs), ExpiresAt: msTime(e.ExpirationAtMs), Status: status, Metadata: meta})
	if err != nil {
		return fmt.Errorf("record transaction: %w", err)
	}
	return nil
}
