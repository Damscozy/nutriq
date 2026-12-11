// Package subscriptions owns plans, tiers, entitlements and native in-app subscriptions purchased through
// RevenueCat (ADR-008). The backend is the only authority on what a user may access: state changes only from an
// authenticated RevenueCat webhook or from RevenueCat's REST API, never from a client's claim of success.
package subscriptions

import "time"

// Tiers.
const (
	TierFree    = "free"
	TierPlus    = "plus"
	TierPremium = "premium"
)

// Subscription statuses stored in subscriptions.status.
const (
	StatusActive       = "active"        // paid (or free) and renewing
	StatusTrialing     = "trialing"      // free trial confirmed by the store
	StatusCancelled    = "cancelled"     // auto-renew off; access continues until expires_at
	StatusGracePeriod  = "grace_period"  // renewal failed; store grace period keeps access
	StatusBillingIssue = "billing_issue" // renewal failed, no grace period; access ends at expires_at
	StatusExpired      = "expired"
	StatusRevoked      = "revoked" // refunded or revoked by the store
)

// Entitlement codes (subscription_entitlements.code).
const (
	EntAIChat           = "ai_chat"
	EntAdvancedPlans    = "advanced_meal_plans"
	EntInsights         = "nutrition_insights"
	EntProgressReports  = "advanced_progress_reports"
	ProviderRevenueCat  = "revenuecat"
	aiChatWindow        = 24 * time.Hour
	defaultHistoryLimit = 50
)

// Status is the user's subscription as the app sees it. HasPremiumAccess is computed at read time from
// expires_at, so a stale row never keeps access alive.
type Status struct {
	Tier                 string              `json:"tier"`
	TierName             string              `json:"tier_name"`
	Status               string              `json:"status"`
	HasPremiumAccess     bool                `json:"has_premium_access"`
	PlanCode             *string             `json:"plan_code"`
	BillingInterval      *string             `json:"billing_interval"`
	ProductID            *string             `json:"product_id"`
	Store                *string             `json:"store"`
	PeriodType           *string             `json:"period_type"`
	IsTrial              bool                `json:"is_trial"`
	WillRenew            bool                `json:"will_renew"`
	StartedAt            *time.Time          `json:"started_at"`
	ExpiresAt            *time.Time          `json:"expires_at"`
	GracePeriodExpiresAt *time.Time          `json:"grace_period_expires_at"`
	CancelledAt          *time.Time          `json:"cancelled_at"`
	BillingIssueAt       *time.Time          `json:"billing_issue_at"`
	RefundedAt           *time.Time          `json:"refunded_at"`
	Environment          *string             `json:"environment"`
	ManagementURL        *string             `json:"management_url"`
	LastSyncedAt         *time.Time          `json:"last_synced_at"`
	Entitlements         []GrantedFeature    `json:"entitlements"`
	Usage                map[string]Usage    `json:"usage"`
	Billing              BillingAvailability `json:"billing"`
}

type GrantedFeature struct {
	Code       string `json:"code"`
	Name       string `json:"name"`
	DailyLimit *int32 `json:"daily_limit"`
}

type Usage struct {
	Used   int32  `json:"used"`
	Limit  *int32 `json:"limit"`
	Window string `json:"window"`
}

// BillingAvailability tells the app whether purchases can be verified by this server. When neither webhooks nor
// the REST API are configured, a purchase could never unlock anything, so the app must not sell.
type BillingAvailability struct {
	Provider         string `json:"provider"`
	PurchasesEnabled bool   `json:"purchases_enabled"`
	SyncEnabled      bool   `json:"sync_enabled"`
}

type Feature struct {
	Code        string `json:"code"`
	Name        string `json:"name"`
	Description string `json:"description"`
	DailyLimit  *int32 `json:"daily_limit"`
}

// Plan is a sellable plan. Prices are deliberately absent: the app shows the store's localised price.
type Plan struct {
	Code             string    `json:"code"`
	Tier             string    `json:"tier"`
	TierName         string    `json:"tier_name"`
	TierRank         int32     `json:"tier_rank"`
	Name             string    `json:"name"`
	BillingInterval  string    `json:"billing_interval"`
	IOSProductID     *string   `json:"ios_product_id"`
	AndroidProductID *string   `json:"android_product_id"`
	PackageID        *string   `json:"package_id"`
	Recommended      bool      `json:"recommended"`
	IsCurrent        bool      `json:"is_current"`
	Features         []Feature `json:"features"`
}

type Offerings struct {
	Plans           []Plan              `json:"plans"`
	CurrentPlanCode string              `json:"current_plan_code"`
	CurrentTier     string              `json:"current_tier"`
	Billing         BillingAvailability `json:"billing"`
}

type EntitlementState struct {
	Code        string `json:"code"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Granted     bool   `json:"granted"`
	DailyLimit  *int32 `json:"daily_limit"`
	MinimumTier string `json:"minimum_tier"`
}

type Entitlements struct {
	Tier         string             `json:"tier"`
	Entitlements []EntitlementState `json:"entitlements"`
}

type HistoryItem struct {
	ID             string    `json:"id"`
	EventType      string    `json:"event_type"`
	Source         string    `json:"source"`
	PreviousTier   *string   `json:"previous_tier"`
	NewTier        string    `json:"new_tier"`
	PreviousStatus *string   `json:"previous_status"`
	NewStatus      string    `json:"new_status"`
	PlanCode       *string   `json:"plan_code"`
	EffectiveAt    time.Time `json:"effective_at"`
	CreatedAt      time.Time `json:"created_at"`
}

type History struct {
	Items      []HistoryItem `json:"items"`
	NextBefore *time.Time    `json:"next_before"`
}

// SyncResult is returned by sync and restore.
type SyncResult struct {
	Status   Status `json:"status"`
	Changed  bool   `json:"changed"`
	Restored bool   `json:"restored"` // restore only: a paid tier is active after the restore
}

// LegacySubscription is the pre-Phase-12 GET /subscription shape, kept for older app builds.
type LegacySubscription struct {
	Tier     string     `json:"tier"`
	Status   string     `json:"status"`
	RenewsAt *time.Time `json:"renews_at"`
	Provider *string    `json:"provider"`
}
