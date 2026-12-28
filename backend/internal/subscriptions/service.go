package subscriptions

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/notifications/mailer"
)

// Service implements the subscription read model, sync/restore and webhook processing.
type Service struct {
	Q  *db.Queries
	Tx database.TxRunner
	// Customers reads authoritative state from RevenueCat. Nil when REVENUECAT_SECRET_API_KEY is not set: sync
	// and restore then return 503 NOT_CONFIGURED and webhooks are applied from the event payload alone.
	Customers CustomerInfoSource
	// WebhookConfigured is true when incoming webhooks can be authenticated.
	WebhookConfigured bool
	// AcceptSandbox applies SANDBOX events and sandbox purchases (TestFlight, App Review, internal testing).
	AcceptSandbox bool
	// AIEnabled hides AI features from plans and status when no AI provider is configured.
	AIEnabled bool
	Mailer    mailer.Mailer
	Now       func() time.Time
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now().UTC()
	}
	return time.Now().UTC()
}

func (s *Service) billing() BillingAvailability {
	return BillingAvailability{Provider: ProviderRevenueCat, PurchasesEnabled: s.WebhookConfigured || s.Customers != nil,
		SyncEnabled: s.Customers != nil}
}

var errSyncNotConfigured = httpx.NewError(http.StatusServiceUnavailable, httpx.CodeNotConfigured,
	"Subscription sync is not configured on this server.")

func (s *Service) row(ctx context.Context, uid uuid.UUID) (db.Subscription, error) {
	sub, err := s.Q.GetSubscription(ctx, uid)
	if database.IsNotFound(err) {
		if err = s.Q.EnsureSubscription(ctx, uid); err == nil {
			sub, err = s.Q.GetSubscription(ctx, uid)
		}
	}
	return sub, err
}

func (s *Service) rowAndCatalogue(ctx context.Context, uid uuid.UUID, allPlans bool) (sub db.Subscription, c *catalogue, err error) {
	err = database.Together(s.Q,
		database.Into(&sub, func() (db.Subscription, error) { return s.row(ctx, uid) }),
		database.Into(&c, func() (*catalogue, error) { return loadCatalogue(ctx, s.Q, allPlans, s.AIEnabled) }))
	return sub, c, err
}

// Status returns the user's subscription, with access computed now.
func (s *Service) Status(ctx context.Context, uid uuid.UUID) (Status, error) {
	sub, c, err := s.rowAndCatalogue(ctx, uid, true)
	if err != nil {
		return Status{}, err
	}
	return s.buildStatus(ctx, c, sub)
}

func (s *Service) buildStatus(ctx context.Context, c *catalogue, sub db.Subscription) (Status, error) {
	now := s.now()
	tier := EffectiveTier(sub, now)
	st := Status{
		Tier: tier, TierName: c.tierName(tier), Status: sub.Status, HasPremiumAccess: tier != TierFree,
		PlanCode: sub.PlanCode, ProductID: sub.ProductID, Store: sub.Provider, PeriodType: sub.PeriodType,
		WillRenew: sub.WillRenew, StartedAt: sub.StartedAt, ExpiresAt: sub.ExpiresAt, GracePeriodExpiresAt: sub.GracePeriodExpiresAt,
		CancelledAt: sub.CancelledAt, BillingIssueAt: sub.BillingIssueAt, RefundedAt: sub.RefundedAt, Environment: sub.Environment,
		ManagementURL: sub.ManagementUrl, LastSyncedAt: sub.LastSyncedAt, Usage: map[string]Usage{}, Billing: s.billing(),
		Entitlements: []GrantedFeature{},
	}
	// A paid row whose period has ended reads as expired even before the EXPIRATION webhook arrives.
	if sub.Tier != TierFree && tier == TierFree && accessStatuses[sub.Status] {
		st.Status = StatusExpired
		st.WillRenew = false
	}
	st.IsTrial = st.Status == StatusTrialing && tier != TierFree
	if sub.PlanCode != nil {
		if p, ok := c.planByCode(*sub.PlanCode); ok {
			bi := p.BillingInterval
			st.BillingInterval = &bi
		}
	}
	for _, f := range c.features {
		if ok, lim := c.grant(tier, f.Code); ok {
			st.Entitlements = append(st.Entitlements, GrantedFeature{Code: f.Code, Name: f.Name, DailyLimit: lim})
		}
	}
	if ok, lim := c.grant(tier, EntAIChat); ok {
		used, err := s.Q.CountUserChatMessagesSince(ctx, db.CountUserChatMessagesSinceParams{UserID: sub.UserID, CreatedAt: now.Add(-aiChatWindow)})
		if err != nil {
			return Status{}, err
		}
		st.Usage[EntAIChat] = Usage{Used: used, Limit: lim, Window: "rolling_24h"}
	}
	return st, nil
}

// Legacy serves GET /subscription for app builds from before Phase 12.
func (s *Service) Legacy(ctx context.Context, uid uuid.UUID) (LegacySubscription, error) {
	st, err := s.Status(ctx, uid)
	if err != nil {
		return LegacySubscription{}, err
	}
	var renews *time.Time
	if st.WillRenew {
		renews = st.ExpiresAt
	}
	return LegacySubscription{Tier: st.Tier, Status: st.Status, RenewsAt: renews, Provider: st.Store}, nil
}

func (s *Service) Offerings(ctx context.Context, uid uuid.UUID) (Offerings, error) {
	sub, c, err := s.rowAndCatalogue(ctx, uid, false)
	if err != nil {
		return Offerings{}, err
	}
	tier := EffectiveTier(sub, s.now())
	current := TierFree
	if tier != TierFree && sub.PlanCode != nil {
		current = *sub.PlanCode
	}
	out := Offerings{Plans: []Plan{}, CurrentPlanCode: current, CurrentTier: tier, Billing: s.billing()}
	for _, p := range c.plans {
		pl := Plan{Code: p.Code, Tier: p.Tier, TierName: c.tierName(p.Tier), TierRank: c.rank(p.Tier), Name: p.Name,
			BillingInterval: p.BillingInterval, IOSProductID: p.IosProductID, AndroidProductID: p.AndroidProductID,
			PackageID: p.RcPackageID, Recommended: p.Recommended, IsCurrent: p.Code == current, Features: []Feature{}}
		for _, f := range c.features {
			if ok, lim := c.grant(p.Tier, f.Code); ok {
				pl.Features = append(pl.Features, Feature{Code: f.Code, Name: f.Name, Description: f.Description, DailyLimit: lim})
			}
		}
		out.Plans = append(out.Plans, pl)
	}
	return out, nil
}

func (s *Service) Entitlements(ctx context.Context, uid uuid.UUID) (Entitlements, error) {
	sub, c, err := s.rowAndCatalogue(ctx, uid, false)
	if err != nil {
		return Entitlements{}, err
	}
	tier := EffectiveTier(sub, s.now())
	out := Entitlements{Tier: tier, Entitlements: []EntitlementState{}}
	for _, f := range c.features {
		if !f.Available {
			continue
		}
		ok, lim := c.grant(tier, f.Code)
		out.Entitlements = append(out.Entitlements, EntitlementState{Code: f.Code, Name: f.Name, Description: f.Description,
			Granted: ok, DailyLimit: lim, MinimumTier: c.minimumTier(f.Code)})
	}
	return out, nil
}

func (s *Service) History(ctx context.Context, uid uuid.UUID, before *time.Time, limit int) (History, error) {
	if limit <= 0 || limit > 100 {
		limit = defaultHistoryLimit
	}
	rows, err := s.Q.ListSubscriptionHistory(ctx, db.ListSubscriptionHistoryParams{UserID: uid, Before: before, Lim: int32(limit) + 1})
	if err != nil {
		return History{}, err
	}
	out := History{Items: []HistoryItem{}}
	for i, h := range rows {
		if i == limit {
			t := rows[limit-1].CreatedAt
			out.NextBefore = &t
			break
		}
		out.Items = append(out.Items, HistoryItem{ID: h.ID.String(), EventType: h.EventType, Source: h.Source, PreviousTier: h.PreviousTier,
			NewTier: h.NewTier, PreviousStatus: h.PreviousStatus, NewStatus: h.NewStatus, PlanCode: h.PlanCode,
			EffectiveAt: h.EffectiveAt, CreatedAt: h.CreatedAt})
	}
	return out, nil
}

// Sync reads the user's state from RevenueCat and stores it. Only the authenticated user's own id is ever
// sent; nothing the client says about a purchase is used.
func (s *Service) Sync(ctx context.Context, uid uuid.UUID, source string) (SyncResult, error) {
	if s.Customers == nil {
		return SyncResult{}, errSyncNotConfigured
	}
	ci, err := s.Customers.GetCustomer(ctx, uid.String())
	if err != nil {
		slog.WarnContext(ctx, "subscription sync failed", "source", source, "err", err)
		return SyncResult{}, httpx.NewError(http.StatusServiceUnavailable, httpx.CodeServiceUnavailable,
			"We couldn't reach the store right now. Please try again shortly.").Wrap(err)
	}
	var changed bool
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		changed, err = s.reconcile(ctx, q, uid, ci, source, source, nil, nil)
		return err
	})
	if err != nil {
		return SyncResult{}, err
	}
	st, err := s.Status(ctx, uid)
	if err != nil {
		return SyncResult{}, err
	}
	return SyncResult{Status: st, Changed: changed, Restored: source == "restore" && st.HasPremiumAccess}, nil
}

// lockRow locks the user's subscription row, creating the free row if it is missing.
func lockRow(ctx context.Context, q *db.Queries, uid uuid.UUID) (db.Subscription, error) {
	if err := q.EnsureSubscription(ctx, uid); err != nil {
		return db.Subscription{}, err
	}
	return q.GetSubscriptionForUpdate(ctx, uid)
}

// stateFrom copies a row into update params.
func stateFrom(s db.Subscription) db.UpdateSubscriptionStateParams {
	return db.UpdateSubscriptionStateParams{Tier: s.Tier, Status: s.Status, RenewsAt: s.RenewsAt, Provider: s.Provider,
		BillingProvider: s.BillingProvider, PlanCode: s.PlanCode, ProductID: s.ProductID, PeriodType: s.PeriodType,
		WillRenew: s.WillRenew, StartedAt: s.StartedAt, ExpiresAt: s.ExpiresAt, GracePeriodExpiresAt: s.GracePeriodExpiresAt,
		CancelledAt: s.CancelledAt, BillingIssueAt: s.BillingIssueAt, RefundedAt: s.RefundedAt, Environment: s.Environment,
		OriginalTransactionID: s.OriginalTransactionID, ManagementUrl: s.ManagementUrl, LastEventAt: s.LastEventAt,
		LastSyncedAt: s.LastSyncedAt, UserID: s.UserID}
}

func ptr[T any](v T) *T { return &v }

func strp(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func eqTime(a, b *time.Time) bool {
	if a == nil || b == nil {
		return a == b
	}
	return a.Equal(*b)
}

func eqStr(a, b *string) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

// save writes the new state and an audit row when anything meaningful changed.
func save(ctx context.Context, q *db.Queries, prev db.Subscription, next db.UpdateSubscriptionStateParams, eventType, source string,
	webhookID *uuid.UUID, effective time.Time, meta map[string]any) (bool, error) {
	changed := prev.Tier != next.Tier || prev.Status != next.Status || !eqStr(prev.PlanCode, next.PlanCode) ||
		!eqTime(prev.ExpiresAt, next.ExpiresAt) || prev.WillRenew != next.WillRenew || !eqTime(prev.GracePeriodExpiresAt, next.GracePeriodExpiresAt)
	if _, err := q.UpdateSubscriptionState(ctx, next); err != nil {
		return false, err
	}
	if !changed {
		return false, nil
	}
	if meta == nil {
		meta = map[string]any{}
	}
	if next.ProductID != nil {
		meta["product_id"] = *next.ProductID
	}
	if next.Environment != nil {
		meta["environment"] = *next.Environment
	}
	b, _ := json.Marshal(meta)
	pt, ps := prev.Tier, prev.Status
	return true, q.InsertSubscriptionHistory(ctx, db.InsertSubscriptionHistoryParams{UserID: prev.UserID, EventType: eventType, Source: source,
		PreviousTier: &pt, NewTier: next.Tier, PreviousStatus: &ps, NewStatus: next.Status, PlanCode: next.PlanCode,
		EffectiveAt: effective, WebhookEventID: webhookID, Metadata: b})
}

// reconcile replaces the user's state with what RevenueCat reports. Because it reads the current state rather
// than replaying an event, out-of-order and duplicate webhooks converge on the same answer.
func (s *Service) reconcile(ctx context.Context, q *db.Queries, uid uuid.UUID, ci *CustomerInfo, eventType, source string,
	webhookID *uuid.UUID, eventAt *time.Time) (bool, error) {
	c, err := loadCatalogue(ctx, q, true, s.AIEnabled)
	if err != nil {
		return false, err
	}
	prev, err := lockRow(ctx, q, uid)
	if err != nil {
		return false, err
	}
	next := deriveFromCustomer(c, ci, s.now(), prev, s.AcceptSandbox)
	if eventAt != nil && (next.LastEventAt == nil || eventAt.After(*next.LastEventAt)) {
		next.LastEventAt = eventAt
	}
	if err := q.UpsertProviderCustomer(ctx, db.UpsertProviderCustomerParams{UserID: uid, Provider: ProviderRevenueCat, ProviderCustomerID: uid.String()}); err != nil {
		return false, err
	}
	return save(ctx, q, prev, next, eventType, source, webhookID, s.now(), nil)
}

// deriveFromCustomer maps RevenueCat customer info to a subscription row.
func deriveFromCustomer(c *catalogue, ci *CustomerInfo, now time.Time, prev db.Subscription, acceptSandbox bool) db.UpdateSubscriptionStateParams {
	next := stateFrom(prev)
	next.LastSyncedAt = &now
	next.BillingProvider = ptr(ProviderRevenueCat)
	next.ManagementUrl = ci.Subscriber.ManagementURL

	type cand struct {
		tier    string
		product string
		ent     RCEntitlement
		sub     RCSubscription
		hasSub  bool
	}
	var best *cand
	for rcID, e := range ci.Subscriber.Entitlements {
		tier := c.byRCEnt[rcID]
		if tier == "" {
			continue
		}
		active := e.ExpiresDate == nil || e.ExpiresDate.After(now) || (e.GracePeriodExpiresDate != nil && e.GracePeriodExpiresDate.After(now))
		if !active {
			continue
		}
		sub, hasSub := ci.Subscriber.Subscriptions[e.ProductIdentifier]
		if hasSub && sub.IsSandbox && !acceptSandbox {
			continue
		}
		if hasSub && sub.RefundedAt != nil {
			continue
		}
		plan := e.ProductPlanIdentifier
		if hasSub && sub.ProductPlanIdentifier != nil {
			plan = sub.ProductPlanIdentifier
		}
		cd := cand{tier: tier, product: productKey(e.ProductIdentifier, plan), ent: e, sub: sub, hasSub: hasSub}
		if best == nil || c.rank(tier) > c.rank(best.tier) {
			best = &cd
		}
	}

	resetPaid := func() {
		next.PlanCode, next.ProductID, next.PeriodType, next.StartedAt, next.ExpiresAt = nil, nil, nil, nil, nil
		next.GracePeriodExpiresAt, next.CancelledAt, next.BillingIssueAt, next.RefundedAt = nil, nil, nil, nil
		next.RenewsAt, next.Provider, next.Environment = nil, nil, nil
	}

	if best == nil {
		// No active paid entitlement. Report the most recent known subscription as expired or revoked.
		var lastKey string
		var last RCSubscription
		for key, sub := range ci.Subscriber.Subscriptions {
			if sub.IsSandbox && !acceptSandbox {
				continue
			}
			if _, ok := c.planForProduct(productKey(key, sub.ProductPlanIdentifier)); !ok {
				continue
			}
			if lastKey == "" || (sub.ExpiresDate != nil && (last.ExpiresDate == nil || sub.ExpiresDate.After(*last.ExpiresDate))) {
				lastKey, last = key, sub
			}
		}
		next.Tier, next.WillRenew = TierFree, false
		if lastKey == "" {
			resetPaid()
			next.Status = StatusActive // the free plan
			return next
		}
		pk := productKey(lastKey, last.ProductPlanIdentifier)
		next.Status = StatusExpired
		if last.RefundedAt != nil {
			next.Status = StatusRevoked
		}
		p, _ := c.planForProduct(pk)
		next.PlanCode, next.ProductID, next.Provider = &p.Code, &pk, storeProvider(last.Store)
		next.ExpiresAt, next.RefundedAt, next.CancelledAt = last.ExpiresDate, last.RefundedAt, last.UnsubscribeDetectedAt
		next.BillingIssueAt, next.GracePeriodExpiresAt, next.RenewsAt = last.BillingIssuesDetectedAt, nil, nil
		next.PeriodType, next.StartedAt = normPeriod(last.PeriodType), last.OriginalPurchaseDate
		next.Environment = envOf(last.IsSandbox)
		return next
	}

	next.Tier = best.tier
	next.ProductID = &best.product
	next.PlanCode = nil
	if p, ok := c.planForProduct(best.product); ok {
		next.PlanCode = &p.Code
	}
	next.ExpiresAt = best.ent.ExpiresDate
	next.GracePeriodExpiresAt = best.ent.GracePeriodExpiresDate
	next.RefundedAt = nil
	if !best.hasSub {
		// Promotional or lifetime grant without a store subscription.
		next.Status, next.WillRenew, next.Provider, next.PeriodType = StatusActive, false, ptr("promotional"), nil
		next.StartedAt, next.CancelledAt, next.BillingIssueAt, next.RenewsAt = best.ent.PurchaseDate, nil, nil, nil
		return next
	}
	sub := best.sub
	if sub.GracePeriodExpiresDate != nil {
		next.GracePeriodExpiresAt = sub.GracePeriodExpiresDate
	}
	next.Provider, next.PeriodType, next.StartedAt = storeProvider(sub.Store), normPeriod(sub.PeriodType), sub.OriginalPurchaseDate
	next.CancelledAt, next.BillingIssueAt, next.Environment = sub.UnsubscribeDetectedAt, sub.BillingIssuesDetectedAt, envOf(sub.IsSandbox)
	next.WillRenew = sub.UnsubscribeDetectedAt == nil && sub.ExpiresDate != nil
	switch {
	case sub.BillingIssuesDetectedAt != nil && next.GracePeriodExpiresAt != nil && next.GracePeriodExpiresAt.After(now):
		next.Status = StatusGracePeriod
	case sub.BillingIssuesDetectedAt != nil:
		next.Status = StatusBillingIssue
	case sub.UnsubscribeDetectedAt != nil:
		next.Status = StatusCancelled
	case sub.PeriodType == "trial":
		next.Status = StatusTrialing
	default:
		next.Status = StatusActive
	}
	next.RenewsAt = nil
	if next.WillRenew {
		next.RenewsAt = next.ExpiresAt
	}
	return next
}

func envOf(sandbox bool) *string {
	if sandbox {
		return ptr("sandbox")
	}
	return ptr("production")
}

// RetryWebhooks reprocesses stored events that failed (for example while RevenueCat was unreachable).
func (s *Service) RetryWebhooks(ctx context.Context) error {
	ids, err := s.Q.ListRetryableWebhookEvents(ctx, db.ListRetryableWebhookEventsParams{MaxAttempts: maxWebhookAttempts, MinAgeSeconds: 60, Lim: 50})
	if err != nil {
		return err
	}
	var failed int
	for _, id := range ids {
		if _, err := s.ProcessStoredEvent(ctx, id); err != nil {
			failed++
		}
	}
	if failed > 0 {
		return fmt.Errorf("%d of %d webhook events still failing", failed, len(ids))
	}
	return nil
}

var errUnknownUser = errors.New("no NutriQ user matches the event")
