package config

import (
	"strings"
	"testing"
	"time"
)

func setBaseValidEnv(t *testing.T) {
	t.Helper()
	t.Setenv("APP_ENV", "development")
	t.Setenv("DATABASE_URL", "postgres://nutriq:pass@localhost:5432/nutriq")
	t.Setenv("JWT_SECRET", "0123456789abcdef0123456789abcdef")
	t.Setenv("MAIL_DRIVER", "log")
	t.Setenv("ENSEND_API_KEY", "")
	t.Setenv("SMTP_HOST", "")
	t.Setenv("CORS_ALLOWED_ORIGINS", "")
	t.Setenv("PASSWORD_MIN_LENGTH", "8")
	t.Setenv("PASSWORD_RESET_TTL", "30m")
	t.Setenv("REVENUECAT_SECRET_API_KEY", "")
	t.Setenv("REVENUECAT_WEBHOOK_AUTH", "")
	t.Setenv("BCRYPT_COST", "12")
}

func TestLoadValidDefaultsAndOverrides(t *testing.T) {
	setBaseValidEnv(t)
	t.Setenv("HTTP_ADDR", " :9090 ")
	t.Setenv("BCRYPT_COST", "10")
	t.Setenv("AUTO_MIGRATE", "false")
	t.Setenv("ACCESS_TOKEN_TTL", "5m")
	t.Setenv("GOOGLE_CLIENT_IDS", " id1 , id2/ , ")
	t.Setenv("CORS_ALLOWED_ORIGINS", "http://localhost:8081/, https://app.nutriq.dev/")
	t.Setenv("OPENAI_API_KEY", "sk-test")
	t.Setenv("REVENUECAT_SECRET_API_KEY", "sk_rc_secret")
	t.Setenv("REVENUECAT_WEBHOOK_AUTH", "webhook-secret-16chars")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() unexpected error: %v", err)
	}
	if cfg.HTTPAddr != ":9090" {
		t.Errorf("HTTPAddr = %q, want :9090", cfg.HTTPAddr)
	}
	if cfg.BcryptCost != 10 {
		t.Errorf("BcryptCost = %d, want 10", cfg.BcryptCost)
	}
	if cfg.AutoMigrate {
		t.Error("AutoMigrate = true, want false")
	}
	if cfg.AccessTokenTTL != 5*time.Minute {
		t.Errorf("AccessTokenTTL = %v, want 5m", cfg.AccessTokenTTL)
	}
	if len(cfg.GoogleClientIDs) != 2 || cfg.GoogleClientIDs[1] != "id2" {
		t.Errorf("GoogleClientIDs = %v, want [id1 id2]", cfg.GoogleClientIDs)
	}
	if len(cfg.CORSAllowedOrigins) != 2 || cfg.CORSAllowedOrigins[0] != "http://localhost:8081" {
		t.Errorf("CORSAllowedOrigins = %v", cfg.CORSAllowedOrigins)
	}
	if !cfg.AIConfigured() {
		t.Error("AIConfigured() = false, want true")
	}
	if !cfg.RevenueCat.APIConfigured() || !cfg.RevenueCat.WebhookConfigured() {
		t.Error("RevenueCat API/Webhook should be configured")
	}
	s := cfg.String()
	if strings.Contains(s, "sk-test") || strings.Contains(s, "sk_rc_secret") || strings.Contains(s, "webhook-secret") {
		t.Errorf("String() leaked secret: %q", s)
	}
	if !strings.Contains(s, "ai_configured=true") {
		t.Errorf("String() = %q, want ai_configured=true", s)
	}
}

func TestLoadInvalidParsersFallbackToDefaults(t *testing.T) {
	setBaseValidEnv(t)
	t.Setenv("SMTP_PORT", "not-an-int")
	t.Setenv("AUTO_MIGRATE", "not-a-bool")
	t.Setenv("ACCESS_TOKEN_TTL", "not-a-duration")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() unexpected error: %v", err)
	}
	if cfg.SMTPPort != 587 || !cfg.AutoMigrate || cfg.AccessTokenTTL != 15*time.Minute {
		t.Errorf("unexpected fallback values: port=%d autoMigrate=%v ttl=%v", cfg.SMTPPort, cfg.AutoMigrate, cfg.AccessTokenTTL)
	}
	def := DefaultPasswordPolicy()
	if def.MinLength != 8 || !def.RequireLetter || !def.RequireNumber || def.MaxLengthBytes != 72 {
		t.Errorf("DefaultPasswordPolicy() = %+v", def)
	}
}

func TestValidateErrors(t *testing.T) {
	cases := []struct {
		name string
		env  map[string]string
		want string
	}{
		{
			name: "missing database and short jwt",
			env:  map[string]string{"DATABASE_URL": "", "JWT_SECRET": "short"},
			want: "DATABASE_URL is required; JWT_SECRET must be at least 32 bytes",
		},
		{
			name: "invalid mail driver",
			env:  map[string]string{"MAIL_DRIVER": "carrier_pigeon"},
			want: "MAIL_DRIVER must be log, smtp or ensend",
		},
		{
			name: "ensend missing key and bad mail from",
			env:  map[string]string{"MAIL_DRIVER": "ensend", "ENSEND_API_KEY": "", "MAIL_FROM": "invalid"},
			want: "ENSEND_API_KEY is required",
		},
		{
			name: "smtp missing host",
			env:  map[string]string{"MAIL_DRIVER": "smtp", "SMTP_HOST": ""},
			want: "SMTP_HOST is required",
		},
		{
			name: "production forbids log mailer",
			env:  map[string]string{"APP_ENV": "production", "MAIL_DRIVER": "log"},
			want: "not allowed in production",
		},
		{
			name: "cors wildcard and bad scheme",
			env:  map[string]string{"CORS_ALLOWED_ORIGINS": "*,ftp://bad"},
			want: "not *",
		},
		{
			name: "password min length out of range",
			env:  map[string]string{"PASSWORD_MIN_LENGTH": "4"},
			want: "PASSWORD_MIN_LENGTH must be between 8 and 64",
		},
		{
			name: "password reset ttl out of range",
			env:  map[string]string{"PASSWORD_RESET_TTL": "1m"},
			want: "PASSWORD_RESET_TTL must be between 5m and 2h",
		},
		{
			name: "revenuecat public key rejected",
			env:  map[string]string{"REVENUECAT_SECRET_API_KEY": "appl_public_key"},
			want: "must be a secret key",
		},
		{
			name: "revenuecat webhook auth too short",
			env:  map[string]string{"REVENUECAT_WEBHOOK_AUTH": "short"},
			want: "at least 16 characters",
		},
		{
			name: "bcrypt cost out of range",
			env:  map[string]string{"BCRYPT_COST": "20"},
			want: "BCRYPT_COST must be between 4 and 15",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			setBaseValidEnv(t)
			for k, v := range tc.env {
				t.Setenv(k, v)
			}
			_, err := Load()
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("Load() err = %v, want substring %q", err, tc.want)
			}
		})
	}
}
