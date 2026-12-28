package subscriptions

import (
	"context"
	"net/http"
	"strconv"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
)

// catalogue is the tier/entitlement/plan configuration, read from the database on each use. It is a handful of
// rows, so no cache is kept (a cache could keep a removed entitlement alive).
type catalogue struct {
	tiers    map[string]db.SubscriptionTier
	byRCEnt  map[string]string // RevenueCat entitlement id -> tier
	features []db.SubscriptionEntitlement
	grants   map[string]map[string]*int32 // tier -> entitlement -> daily limit
	plans    []db.SubscriptionPlan
}

// aiFeatures need a configured AI provider. Without one they are hidden and never sold or enforced.
var aiFeatures = map[string]bool{EntAIChat: true, EntInsights: true}

func loadCatalogue(ctx context.Context, q *db.Queries, allPlans, aiEnabled bool) (*catalogue, error) {
	var tiers []db.SubscriptionTier
	var feats []db.SubscriptionEntitlement
	var grants []db.SubscriptionTierEntitlement
	var plans []db.SubscriptionPlan
	listPlans := q.ListActiveSubscriptionPlans
	if allPlans {
		listPlans = q.ListAllSubscriptionPlans
	}
	err := database.Together(q,
		database.Into(&tiers, func() ([]db.SubscriptionTier, error) { return q.ListSubscriptionTiers(ctx) }),
		database.Into(&feats, func() ([]db.SubscriptionEntitlement, error) { return q.ListSubscriptionEntitlements(ctx) }),
		database.Into(&grants, func() ([]db.SubscriptionTierEntitlement, error) { return q.ListTierEntitlements(ctx) }),
		database.Into(&plans, func() ([]db.SubscriptionPlan, error) { return listPlans(ctx) }))
	if err != nil {
		return nil, err
	}
	for i := range feats {
		if aiFeatures[feats[i].Code] && !aiEnabled {
			feats[i].Available = false
		}
		if feats[i].Code == EntAdvancedPlans && !aiEnabled {
			feats[i].Name, feats[i].Description = "Monthly meal plans", "Plan a whole month at a time."
		}
	}
	c := &catalogue{tiers: map[string]db.SubscriptionTier{}, byRCEnt: map[string]string{}, features: feats,
		grants: map[string]map[string]*int32{}, plans: plans}
	for _, t := range tiers {
		c.tiers[t.Code] = t
		if t.RcEntitlementID != nil {
			c.byRCEnt[*t.RcEntitlementID] = t.Code
		}
	}
	for _, g := range grants {
		if c.grants[g.Tier] == nil {
			c.grants[g.Tier] = map[string]*int32{}
		}
		c.grants[g.Tier][g.Entitlement] = g.DailyLimit
	}
	return c, nil
}

func (c *catalogue) rank(tier string) int32 { return c.tiers[tier].Rank }

func (c *catalogue) tierName(tier string) string {
	if t, ok := c.tiers[tier]; ok {
		return t.Name
	}
	return tier
}

func (c *catalogue) feature(code string) (db.SubscriptionEntitlement, bool) {
	for _, f := range c.features {
		if f.Code == code {
			return f, true
		}
	}
	return db.SubscriptionEntitlement{}, false
}

// grant reports whether tier grants an available entitlement, and its daily limit.
func (c *catalogue) grant(tier, code string) (bool, *int32) {
	f, ok := c.feature(code)
	if !ok || !f.Available {
		return false, nil
	}
	lim, ok := c.grants[tier][code]
	return ok, lim
}

// minimumTier is the lowest-ranked paid-or-free tier that grants code ("" when none does).
func (c *catalogue) minimumTier(code string) string {
	best := ""
	for t := range c.tiers {
		if ok, _ := c.grant(t, code); ok && (best == "" || c.rank(t) < c.rank(best)) {
			best = t
		}
	}
	return best
}

func (c *catalogue) planByCode(code string) (db.SubscriptionPlan, bool) {
	for _, p := range c.plans {
		if p.Code == code {
			return p, true
		}
	}
	return db.SubscriptionPlan{}, false
}

// planForProduct matches a store product id (iOS id, or Android `subscription:baseplan`; a bare Android
// subscription id matches when only one plan uses it).
func (c *catalogue) planForProduct(product string) (db.SubscriptionPlan, bool) {
	if product == "" {
		return db.SubscriptionPlan{}, false
	}
	var prefix []db.SubscriptionPlan
	for _, p := range c.plans {
		if (p.IosProductID != nil && *p.IosProductID == product) || (p.AndroidProductID != nil && *p.AndroidProductID == product) {
			return p, true
		}
		if p.AndroidProductID != nil && len(*p.AndroidProductID) > len(product) && (*p.AndroidProductID)[:len(product)+1] == product+":" {
			prefix = append(prefix, p)
		}
	}
	if len(prefix) == 1 {
		return prefix[0], true
	}
	return db.SubscriptionPlan{}, false
}

// accessStatuses can still carry access while expires_at (or the grace period) is in the future.
var accessStatuses = map[string]bool{StatusActive: true, StatusTrialing: true, StatusCancelled: true,
	StatusGracePeriod: true, StatusBillingIssue: true}

// EffectiveTier is the tier a subscription row grants right now. Paid access requires an access status and an
// unexpired period (or an unexpired store grace period); anything else falls back to free.
func EffectiveTier(s db.Subscription, now time.Time) string {
	if s.Tier == TierFree || !accessStatuses[s.Status] {
		return TierFree
	}
	if s.ExpiresAt == nil || s.ExpiresAt.After(now) {
		return s.Tier
	}
	if s.GracePeriodExpiresAt != nil && s.GracePeriodExpiresAt.After(now) {
		return s.Tier
	}
	return TierFree
}

// Gate enforces entitlements on protected operations. It reads the subscription row on every call.
type Gate struct {
	Q *db.Queries
	// AIEnabled mirrors whether an AI provider is configured; AI features are not gated when it is off (the
	// endpoints themselves answer 503 AI_NOT_CONFIGURED).
	AIEnabled bool
	Now       func() time.Time
}

func (g Gate) now() time.Time {
	if g.Now != nil {
		return g.Now()
	}
	return time.Now()
}

func (g Gate) tier(ctx context.Context, uid uuid.UUID) (string, error) {
	s, err := g.Q.GetSubscription(ctx, uid)
	if database.IsNotFound(err) {
		return TierFree, nil
	}
	if err != nil {
		return "", err
	}
	return EffectiveTier(s, g.now()), nil
}

func (g Gate) tierAndCatalogue(ctx context.Context, uid uuid.UUID) (tier string, c *catalogue, err error) {
	err = database.Together(g.Q,
		database.Into(&tier, func() (string, error) { return g.tier(ctx, uid) }),
		database.Into(&c, func() (*catalogue, error) { return loadCatalogue(ctx, g.Q, false, g.AIEnabled) }))
	return tier, c, err
}

// Require returns 403 PREMIUM_REQUIRED unless the user's current tier grants the entitlement.
func (g Gate) Require(ctx context.Context, uid uuid.UUID, code string) error {
	tier, c, err := g.tierAndCatalogue(ctx, uid)
	if err != nil {
		return err
	}
	f, known := c.feature(code)
	if !known || !f.Available {
		return nil // not offered on this server: the endpoint reports its own unavailability
	}
	if ok, _ := c.grant(tier, code); ok {
		return nil
	}
	return httpx.NewError(http.StatusForbidden, httpx.CodePremiumRequired, "This feature needs a NutriQ subscription.").
		WithDetails(map[string]string{"entitlement": code, "feature": f.Name, "required_tier": c.minimumTier(code), "current_tier": tier})
}

// CheckAIChat enforces the AI assistant's rolling 24-hour message allowance for the user's tier. It returns
// 429 AI_LIMIT_REACHED when the allowance is used up, and PREMIUM_REQUIRED if the tier has no AI access at all.
func (g Gate) CheckAIChat(ctx context.Context, uid uuid.UUID) error {
	tier, c, err := g.tierAndCatalogue(ctx, uid)
	if err != nil {
		return err
	}
	if f, known := c.feature(EntAIChat); !known || !f.Available {
		return nil
	}
	ok, lim := c.grant(tier, EntAIChat)
	if !ok {
		return g.Require(ctx, uid, EntAIChat)
	}
	if lim == nil {
		return nil
	}
	used, err := g.Q.CountUserChatMessagesSince(ctx, db.CountUserChatMessagesSinceParams{UserID: uid, CreatedAt: g.now().Add(-aiChatWindow)})
	if err != nil {
		return err
	}
	if used < *lim {
		return nil
	}
	next := ""
	for t := range c.tiers {
		if ok, l := c.grant(t, EntAIChat); ok && c.rank(t) > c.rank(tier) && (l == nil || *l > *lim) && (next == "" || c.rank(t) < c.rank(next)) {
			next = t
		}
	}
	return httpx.NewError(http.StatusTooManyRequests, httpx.CodeAILimitReached, "You've used today's AI messages. Try again later or upgrade for more.").
		WithDetails(map[string]string{"limit": strconv.Itoa(int(*lim)), "used": strconv.Itoa(int(used)), "window_hours": "24",
			"current_tier": tier, "upgrade_tier": next})
}

// Tier returns the user's effective tier now (free when they have no subscription row).
func (g Gate) Tier(ctx context.Context, uid uuid.UUID) (string, error) { return g.tier(ctx, uid) }
