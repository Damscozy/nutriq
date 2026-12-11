package subscriptions

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// CustomerInfoSource reads the authoritative customer state from the billing provider. Implemented by
// RevenueCatClient; tests use a fake.
type CustomerInfoSource interface {
	GetCustomer(ctx context.Context, appUserID string) (*CustomerInfo, error)
}

// RevenueCatClient calls the RevenueCat REST API v1 with the server-side secret key.
type RevenueCatClient struct {
	BaseURL string
	APIKey  string
	HTTP    *http.Client
}

func NewRevenueCatClient(baseURL, apiKey string) *RevenueCatClient {
	return &RevenueCatClient{BaseURL: strings.TrimRight(baseURL, "/"), APIKey: apiKey, HTTP: &http.Client{Timeout: 10 * time.Second}}
}

// ErrProviderUnavailable means RevenueCat could not be reached or returned an error; state is left unchanged.
var ErrProviderUnavailable = errors.New("revenuecat unavailable")

// CustomerInfo is the subset of GET /v1/subscribers/{app_user_id} the backend uses.
type CustomerInfo struct {
	RequestDate time.Time `json:"request_date"`
	Subscriber  struct {
		OriginalAppUserID string                      `json:"original_app_user_id"`
		ManagementURL     *string                     `json:"management_url"`
		Entitlements      map[string]RCEntitlement    `json:"entitlements"`
		Subscriptions     map[string]RCSubscription   `json:"subscriptions"`
		NonSubscriptions  map[string][]RCNonRenewable `json:"non_subscriptions"`
	} `json:"subscriber"`
}

type RCEntitlement struct {
	ExpiresDate            *time.Time `json:"expires_date"`
	GracePeriodExpiresDate *time.Time `json:"grace_period_expires_date"`
	ProductIdentifier      string     `json:"product_identifier"`
	ProductPlanIdentifier  *string    `json:"product_plan_identifier"`
	PurchaseDate           *time.Time `json:"purchase_date"`
}

type RCSubscription struct {
	ExpiresDate             *time.Time `json:"expires_date"`
	PurchaseDate            *time.Time `json:"purchase_date"`
	OriginalPurchaseDate    *time.Time `json:"original_purchase_date"`
	PeriodType              string     `json:"period_type"`
	Store                   string     `json:"store"`
	IsSandbox               bool       `json:"is_sandbox"`
	UnsubscribeDetectedAt   *time.Time `json:"unsubscribe_detected_at"`
	BillingIssuesDetectedAt *time.Time `json:"billing_issues_detected_at"`
	GracePeriodExpiresDate  *time.Time `json:"grace_period_expires_date"`
	RefundedAt              *time.Time `json:"refunded_at"`
	AutoResumeDate          *time.Time `json:"auto_resume_date"`
	StoreTransactionID      string     `json:"store_transaction_id"`
	ProductPlanIdentifier   *string    `json:"product_plan_identifier"`
}

type RCNonRenewable struct {
	ID           string     `json:"id"`
	PurchaseDate *time.Time `json:"purchase_date"`
	Store        string     `json:"store"`
	IsSandbox    bool       `json:"is_sandbox"`
}

func (c *RevenueCatClient) GetCustomer(ctx context.Context, appUserID string) (*CustomerInfo, error) {
	if c == nil || c.APIKey == "" {
		return nil, fmt.Errorf("%w: not configured", ErrProviderUnavailable)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.BaseURL+"/subscribers/"+url.PathEscape(appUserID), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+c.APIKey)
	req.Header.Set("Accept", "application/json")
	res, err := c.HTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrProviderUnavailable, err)
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, 2<<20))
	if err != nil {
		return nil, fmt.Errorf("%w: read: %v", ErrProviderUnavailable, err)
	}
	if res.StatusCode != http.StatusOK && res.StatusCode != http.StatusCreated {
		// The body may echo identifiers, so only the status is reported.
		return nil, fmt.Errorf("%w: status %d", ErrProviderUnavailable, res.StatusCode)
	}
	var ci CustomerInfo
	if err := json.Unmarshal(body, &ci); err != nil {
		return nil, fmt.Errorf("%w: decode: %v", ErrProviderUnavailable, err)
	}
	return &ci, nil
}

// productKey turns a RevenueCat product identifier into the id stored on plans. Google Play subscriptions are
// reported as the subscription id plus a separate base plan id; plans store `subscription:baseplan`.
func productKey(product string, plan *string) string {
	if plan != nil && *plan != "" && !strings.Contains(product, ":") {
		return product + ":" + *plan
	}
	return product
}

// Webhook payloads.

type WebhookPayload struct {
	APIVersion string       `json:"api_version"`
	Event      WebhookEvent `json:"event"`
}

type WebhookEvent struct {
	ID                        string   `json:"id"`
	Type                      string   `json:"type"`
	AppUserID                 string   `json:"app_user_id"`
	OriginalAppUserID         string   `json:"original_app_user_id"`
	Aliases                   []string `json:"aliases"`
	TransferredFrom           []string `json:"transferred_from"`
	TransferredTo             []string `json:"transferred_to"`
	ProductID                 string   `json:"product_id"`
	NewProductID              string   `json:"new_product_id"`
	EntitlementIDs            []string `json:"entitlement_ids"`
	PeriodType                string   `json:"period_type"`
	PurchasedAtMs             *int64   `json:"purchased_at_ms"`
	ExpirationAtMs            *int64   `json:"expiration_at_ms"`
	GracePeriodExpirationAtMs *int64   `json:"grace_period_expiration_at_ms"`
	EventTimestampMs          int64    `json:"event_timestamp_ms"`
	Environment               string   `json:"environment"`
	Store                     string   `json:"store"`
	TransactionID             string   `json:"transaction_id"`
	OriginalTransactionID     string   `json:"original_transaction_id"`
	PriceInPurchasedCurrency  *float64 `json:"price_in_purchased_currency"`
	Currency                  string   `json:"currency"`
	CancelReason              string   `json:"cancel_reason"`
	ExpirationReason          string   `json:"expiration_reason"`
	IsTrialConversion         bool     `json:"is_trial_conversion"`
	AutoResumeAtMs            *int64   `json:"auto_resume_at_ms"`
}

func msTime(ms *int64) *time.Time {
	if ms == nil || *ms <= 0 {
		return nil
	}
	t := time.UnixMilli(*ms).UTC()
	return &t
}

func (e WebhookEvent) eventTime() time.Time { return time.UnixMilli(e.EventTimestampMs).UTC() }

// Event types the backend acts on. Anything else is stored and marked ignored.
var handledEvents = map[string]bool{
	"INITIAL_PURCHASE": true, "RENEWAL": true, "CANCELLATION": true, "UNCANCELLATION": true,
	"NON_RENEWING_PURCHASE": true, "SUBSCRIPTION_PAUSED": true, "EXPIRATION": true, "BILLING_ISSUE": true,
	"PRODUCT_CHANGE": true, "SUBSCRIPTION_EXTENDED": true, "TRANSFER": true, "REFUND_REVERSED": true,
	"TEMPORARY_ENTITLEMENT_GRANT": true,
}

func storeProvider(store string) *string {
	var v string
	switch strings.ToUpper(store) {
	case "APP_STORE", "MAC_APP_STORE":
		v = "app_store"
	case "PLAY_STORE":
		v = "play_store"
	case "STRIPE", "RC_BILLING":
		v = "stripe"
	case "PROMOTIONAL":
		v = "promotional"
	case "":
		return nil
	default:
		v = "other"
	}
	return &v
}

func normPeriod(p string) *string {
	v := strings.ToLower(p)
	switch v {
	case "normal", "trial", "intro", "promotional", "prepaid":
		return &v
	}
	return nil
}

// zeroDecimal and threeDecimal currencies; every other ISO 4217 currency has two minor-unit digits.
var minorDigits = map[string]int{
	"BIF": 0, "CLP": 0, "DJF": 0, "GNF": 0, "ISK": 0, "JPY": 0, "KMF": 0, "KRW": 0, "PYG": 0, "RWF": 0, "UGX": 0,
	"UYI": 0, "VND": 0, "VUV": 0, "XAF": 0, "XOF": 0, "XPF": 0,
	"BHD": 3, "IQD": 3, "JOD": 3, "KWD": 3, "LYD": 3, "OMR": 3, "TND": 3,
}

// toMinor converts a decimal store price into integer minor units for currency, rounding half away from zero.
func toMinor(amount float64, currency string) int64 {
	d, ok := minorDigits[currency]
	if !ok {
		d = 2
	}
	m := amount
	for i := 0; i < d; i++ {
		m *= 10
	}
	if m < 0 {
		return int64(m - 0.5)
	}
	return int64(m + 0.5)
}
