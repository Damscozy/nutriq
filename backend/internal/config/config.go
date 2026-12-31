// Package config loads runtime configuration from environment variables. Secrets are never hard-coded.
package config

import (
	"errors"
	"fmt"
	"net/mail"
	"os"
	"strconv"
	"strings"
	"time"
)

// NoRedis as REDIS_URL means a single API instance: rate limits are kept in memory and the API runs the background jobs.
const NoRedis = "none"

type Config struct {
	Env string // development | test | production
	// AnalyticsRetention is how long raw product analytics events are kept (ANALYTICS_RETENTION_DAYS, default 395).
	AnalyticsRetention time.Duration
	HTTPAddr           string
	DatabaseURL        string
	RedisURL           string
	JWTSecret          []byte
	AccessTokenTTL     time.Duration
	RefreshTokenTTL    time.Duration
	// RefreshReuseGrace is how long a used refresh token still works, for phones that lost the reply. 0 turns it off.
	RefreshReuseGrace time.Duration
	BcryptCost        int
	AutoMigrate       bool
	LogLevel          string

	MailDriver   string // log | smtp | ensend
	EnsendAPIKey string
	SMTPHost     string
	SMTPPort     int
	SMTPUsername string
	SMTPPassword string
	MailFrom     string

	OpenAIAPIKey  string
	OpenAIModel   string
	OpenAIBaseURL string

	// Google Sign-In: OAuth client IDs whose ID tokens are accepted (web, iOS, Android). Empty disables it.
	GoogleClientIDs []string

	Password PasswordPolicy
	// PasswordResetTTL is how long a reset link stays valid; PasswordResetURL is the app link the email opens.
	PasswordResetTTL time.Duration
	PasswordResetURL string
	// AdminURL is the admin dashboard's address, for links in emails to staff.
	AdminURL string
	// Versions of the legal documents users accept at registration (recorded in user_consents).
	TermsVersion   string
	PrivacyVersion string

	ExpoPushAccessToken        string
	FirebaseProjectID          string
	FirebaseServiceAccountJSON string
	TrustProxyHeaders          bool
	// CORSAllowedOrigins lists browser origins allowed to call the API. Native apps don't need CORS.
	CORSAllowedOrigins []string

	// RevenueCat (in-app subscriptions). The secret key and webhook secrets are server-side only;
	// the mobile app only ever gets the public SDK keys. Empty values disable the matching feature.
	RevenueCat RevenueCatConfig
	Delivery   DeliveryConfig
}

type DeliveryConfig struct {
	ChowdeckBaseURL      string
	ChowdeckAPIKey       string
	ChowdeckMerchantRefs []string
	GlovoBaseURL         string
	GlovoAPIToken        string
	GlovoChainID         string
	GlovoVendorIDs       []string
	HeyfoodBaseURL       string
	HeyfoodAPIToken      string
}

type RevenueCatConfig struct {
	SecretAPIKey         string // REST API v1 secret key, used to read the authoritative customer state
	APIURL               string
	V2APIKey             string // REST API v2 secret key, used by the admin dashboard to read and change store prices
	V2APIURL             string
	ProjectID            string // RevenueCat project the v2 key belongs to; not secret
	WebhookAuth          string // value RevenueCat sends in the Authorization header
	WebhookSigningSecret string // optional HMAC-SHA256 signing secret (X-RevenueCat-Webhook-Signature)
	AcceptSandbox        bool   // apply SANDBOX events (needed for TestFlight and App Review)
	WebhookMaxSkew       time.Duration
}

// WebhookConfigured reports whether incoming webhooks can be authenticated.
func (r RevenueCatConfig) WebhookConfigured() bool {
	return r.WebhookAuth != "" || r.WebhookSigningSecret != ""
}

// APIConfigured reports whether the backend can read customer state from RevenueCat.
func (r RevenueCatConfig) APIConfigured() bool { return r.SecretAPIKey != "" }

// PricingConfigured reports whether the admin dashboard can read and change store prices.
func (r RevenueCatConfig) PricingConfigured() bool { return r.V2APIKey != "" && r.ProjectID != "" }

// PasswordPolicy is configurable via PASSWORD_* variables. Passwords are capped at 72 bytes (bcrypt limit).
type PasswordPolicy struct {
	MinLength      int  `json:"min_length"`
	RequireLetter  bool `json:"require_letter"`
	RequireNumber  bool `json:"require_number"`
	RequireUpper   bool `json:"require_upper"`
	RequireSymbol  bool `json:"require_symbol"`
	MaxLengthBytes int  `json:"max_length_bytes"`
}

// DefaultPasswordPolicy: at least 8 characters with a letter and a number.
func DefaultPasswordPolicy() PasswordPolicy {
	return PasswordPolicy{MinLength: 8, RequireLetter: true, RequireNumber: true, MaxLengthBytes: 72}
}

func (c Config) IsProduction() bool { return c.Env == "production" }

// AIConfigured reports whether real AI calls can be made. There is no mock fallback (ADR-003).
func (c Config) AIConfigured() bool { return c.OpenAIAPIKey != "" }

func Load() (Config, error) {
	c := Config{
		Env:               get("APP_ENV", "development"),
		HTTPAddr:          get("HTTP_ADDR", ":8080"),
		DatabaseURL:       os.Getenv("DATABASE_URL"),
		RedisURL:          get("REDIS_URL", "redis://localhost:6379/0"),
		JWTSecret:         []byte(os.Getenv("JWT_SECRET")),
		AccessTokenTTL:    getDuration("ACCESS_TOKEN_TTL", 15*time.Minute),
		RefreshTokenTTL:   getDuration("REFRESH_TOKEN_TTL", 30*24*time.Hour),
		RefreshReuseGrace: getDuration("REFRESH_REUSE_GRACE", time.Minute),
		BcryptCost:        getInt("BCRYPT_COST", 12),
		AutoMigrate:       getBool("AUTO_MIGRATE", true),
		LogLevel:          get("LOG_LEVEL", "info"),
		MailDriver:        get("MAIL_DRIVER", "log"),
		EnsendAPIKey:      os.Getenv("ENSEND_API_KEY"),
		SMTPHost:          os.Getenv("SMTP_HOST"),
		SMTPPort:          getInt("SMTP_PORT", 587),
		SMTPUsername:      os.Getenv("SMTP_USERNAME"),
		SMTPPassword:      os.Getenv("SMTP_PASSWORD"),
		MailFrom:          get("MAIL_FROM", "NutriQ <no-reply@nutriq.local>"),
		OpenAIAPIKey:      os.Getenv("OPENAI_API_KEY"),
		OpenAIModel:       get("OPENAI_MODEL", "gpt-4.1-mini"),
		OpenAIBaseURL:     get("OPENAI_BASE_URL", "https://api.openai.com/v1"),
		GoogleClientIDs:   getList("GOOGLE_CLIENT_IDS"),
		Password: PasswordPolicy{
			MinLength:      getInt("PASSWORD_MIN_LENGTH", 8),
			RequireLetter:  getBool("PASSWORD_REQUIRE_LETTER", true),
			RequireNumber:  getBool("PASSWORD_REQUIRE_NUMBER", true),
			RequireUpper:   getBool("PASSWORD_REQUIRE_UPPER", false),
			RequireSymbol:  getBool("PASSWORD_REQUIRE_SYMBOL", false),
			MaxLengthBytes: 72,
		},
		PasswordResetTTL:           getDuration("PASSWORD_RESET_TTL", 30*time.Minute),
		AnalyticsRetention:         time.Duration(getInt("ANALYTICS_RETENTION_DAYS", 395)) * 24 * time.Hour,
		PasswordResetURL:           get("PASSWORD_RESET_URL", "nutriq://reset-password"),
		AdminURL:                   strings.TrimRight(get("ADMIN_URL", "http://localhost:5174/admin"), "/") + "/",
		TermsVersion:               get("TERMS_VERSION", "2026-12-28"),
		PrivacyVersion:             get("PRIVACY_VERSION", "2026-12-28"),
		ExpoPushAccessToken:        os.Getenv("EXPO_PUSH_ACCESS_TOKEN"),
		FirebaseProjectID:          strings.TrimSpace(os.Getenv("FIREBASE_PROJECT_ID")),
		FirebaseServiceAccountJSON: strings.TrimSpace(os.Getenv("FIREBASE_SERVICE_ACCOUNT_JSON")),
		TrustProxyHeaders:          getBool("TRUST_PROXY_HEADERS", false),
		CORSAllowedOrigins:         getList("CORS_ALLOWED_ORIGINS"),
		RevenueCat: RevenueCatConfig{
			SecretAPIKey:         os.Getenv("REVENUECAT_SECRET_API_KEY"),
			APIURL:               strings.TrimRight(get("REVENUECAT_API_URL", "https://api.revenuecat.com/v1"), "/"),
			V2APIKey:             os.Getenv("REVENUECAT_V2_API_KEY"),
			V2APIURL:             strings.TrimRight(get("REVENUECAT_V2_API_URL", "https://api.revenuecat.com/v2"), "/"),
			ProjectID:            os.Getenv("REVENUECAT_PROJECT_ID"),
			WebhookAuth:          os.Getenv("REVENUECAT_WEBHOOK_AUTH"),
			WebhookSigningSecret: os.Getenv("REVENUECAT_WEBHOOK_SIGNING_SECRET"),
			AcceptSandbox:        getBool("REVENUECAT_ACCEPT_SANDBOX", true),
			WebhookMaxSkew:       getDuration("REVENUECAT_WEBHOOK_MAX_SKEW", 5*time.Minute),
		},
		Delivery: DeliveryConfig{
			ChowdeckBaseURL:      get("CHOWDECK_API_URL", "https://api.chowdeck.com/merchant"),
			ChowdeckAPIKey:       strings.TrimSpace(os.Getenv("CHOWDECK_API_KEY")),
			ChowdeckMerchantRefs: getList("CHOWDECK_MERCHANT_REFS"),
			GlovoBaseURL:         get("GLOVO_API_URL", "https://glovo.partner.deliveryhero.io/v2"),
			GlovoAPIToken:        strings.TrimSpace(os.Getenv("GLOVO_API_TOKEN")),
			GlovoChainID:         strings.TrimSpace(os.Getenv("GLOVO_CHAIN_ID")),
			GlovoVendorIDs:       getList("GLOVO_VENDOR_IDS"),
			HeyfoodBaseURL:       strings.TrimSpace(os.Getenv("HEYFOOD_API_URL")),
			HeyfoodAPIToken:      strings.TrimSpace(os.Getenv("HEYFOOD_API_TOKEN")),
		},
	}
	return c, c.Validate()
}

func (c Config) Validate() error {
	var errs []string
	if c.DatabaseURL == "" {
		errs = append(errs, "DATABASE_URL is required")
	}
	if len(c.JWTSecret) < 32 {
		errs = append(errs, "JWT_SECRET must be at least 32 bytes")
	}
	if c.MailDriver != "log" && c.MailDriver != "smtp" && c.MailDriver != "ensend" {
		errs = append(errs, "MAIL_DRIVER must be log, smtp or ensend")
	}
	if c.MailDriver == "ensend" {
		if c.EnsendAPIKey == "" {
			errs = append(errs, "ENSEND_API_KEY is required when MAIL_DRIVER=ensend")
		}
		if _, err := mail.ParseAddress(c.MailFrom); err != nil {
			errs = append(errs, "MAIL_FROM must look like NutriQ <name@example.com>")
		}
	}
	if c.MailDriver == "smtp" && c.SMTPHost == "" {
		errs = append(errs, "SMTP_HOST is required when MAIL_DRIVER=smtp")
	}
	if c.IsProduction() && c.MailDriver == "log" {
		errs = append(errs, "MAIL_DRIVER=log (dev mailer) is not allowed in production")
	}
	for _, o := range c.CORSAllowedOrigins {
		if o == "*" {
			errs = append(errs, "CORS_ALLOWED_ORIGINS must list exact origins, not *")
		} else if !strings.HasPrefix(o, "http://") && !strings.HasPrefix(o, "https://") {
			errs = append(errs, "CORS_ALLOWED_ORIGINS entries must start with http:// or https://")
		}
	}
	if c.Password.MinLength < 8 || c.Password.MinLength > 64 {
		errs = append(errs, "PASSWORD_MIN_LENGTH must be between 8 and 64")
	}
	if c.PasswordResetTTL < 5*time.Minute || c.PasswordResetTTL > 2*time.Hour {
		errs = append(errs, "PASSWORD_RESET_TTL must be between 5m and 2h")
	}
	if k := c.RevenueCat.SecretAPIKey; strings.HasPrefix(k, "appl_") || strings.HasPrefix(k, "goog_") {
		errs = append(errs, "REVENUECAT_SECRET_API_KEY must be a secret key, not a public app key")
	}
	if c.RevenueCat.V2APIKey != "" && c.RevenueCat.ProjectID == "" {
		errs = append(errs, "REVENUECAT_PROJECT_ID is required with REVENUECAT_V2_API_KEY")
	}
	if c.RevenueCat.WebhookAuth != "" && len(c.RevenueCat.WebhookAuth) < 16 {
		errs = append(errs, "REVENUECAT_WEBHOOK_AUTH must be at least 16 characters")
	}
	if c.BcryptCost < 4 || c.BcryptCost > 15 {
		errs = append(errs, "BCRYPT_COST must be between 4 and 15")
	}
	if len(errs) > 0 {
		return errors.New("config: " + strings.Join(errs, "; "))
	}
	return nil
}

func get(k, def string) string {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		return v
	}
	return def
}

func getInt(k string, def int) int {
	if v := os.Getenv(k); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			return n
		}
	}
	return def
}

func getBool(k string, def bool) bool {
	if v := os.Getenv(k); v != "" {
		if b, err := strconv.ParseBool(v); err == nil {
			return b
		}
	}
	return def
}

func getDuration(k string, def time.Duration) time.Duration {
	if v := os.Getenv(k); v != "" {
		if d, err := time.ParseDuration(v); err == nil {
			return d
		}
	}
	return def
}

// String renders the config with secrets redacted, for startup logs.
func (c Config) String() string {
	return fmt.Sprintf("env=%s addr=%s mail=%s ai_configured=%t model=%s google_signin=%t revenuecat_api=%t revenuecat_webhook=%t revenuecat_pricing=%t", c.Env, c.HTTPAddr, c.MailDriver, c.AIConfigured(), c.OpenAIModel, len(c.GoogleClientIDs) > 0, c.RevenueCat.APIConfigured(), c.RevenueCat.WebhookConfigured(), c.RevenueCat.PricingConfigured())
}

// getList reads a comma-separated list, trimming spaces and trailing slashes and dropping empty entries.
func getList(k string) []string {
	var out []string
	for _, v := range strings.Split(os.Getenv(k), ",") {
		if v = strings.TrimRight(strings.TrimSpace(v), "/"); v != "" {
			out = append(out, v)
		}
	}
	return out
}
