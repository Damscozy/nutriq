// Package config loads runtime configuration from environment variables. Secrets are never hard-coded.
package config

import (
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	Env             string // development | test | production
	HTTPAddr        string
	DatabaseURL     string
	RedisURL        string
	JWTSecret       []byte
	AccessTokenTTL  time.Duration
	RefreshTokenTTL time.Duration
	BcryptCost      int
	AutoMigrate     bool
	LogLevel        string

	MailDriver   string // log | smtp
	SMTPHost     string
	SMTPPort     int
	SMTPUsername string
	SMTPPassword string
	MailFrom     string

	OpenAIAPIKey  string
	OpenAIModel   string
	OpenAIBaseURL string

	ExpoPushAccessToken string
	TrustProxyHeaders   bool
}

func (c Config) IsProduction() bool { return c.Env == "production" }

// AIConfigured reports whether real AI calls can be made. There is no mock fallback (ADR-003).
func (c Config) AIConfigured() bool { return c.OpenAIAPIKey != "" }

func Load() (Config, error) {
	c := Config{
		Env:                 get("APP_ENV", "development"),
		HTTPAddr:            get("HTTP_ADDR", ":8080"),
		DatabaseURL:         os.Getenv("DATABASE_URL"),
		RedisURL:            get("REDIS_URL", "redis://localhost:6379/0"),
		JWTSecret:           []byte(os.Getenv("JWT_SECRET")),
		AccessTokenTTL:      getDuration("ACCESS_TOKEN_TTL", 15*time.Minute),
		RefreshTokenTTL:     getDuration("REFRESH_TOKEN_TTL", 30*24*time.Hour),
		BcryptCost:          getInt("BCRYPT_COST", 12),
		AutoMigrate:         getBool("AUTO_MIGRATE", true),
		LogLevel:            get("LOG_LEVEL", "info"),
		MailDriver:          get("MAIL_DRIVER", "log"),
		SMTPHost:            os.Getenv("SMTP_HOST"),
		SMTPPort:            getInt("SMTP_PORT", 587),
		SMTPUsername:        os.Getenv("SMTP_USERNAME"),
		SMTPPassword:        os.Getenv("SMTP_PASSWORD"),
		MailFrom:            get("MAIL_FROM", "NutriQ <no-reply@nutriq.local>"),
		OpenAIAPIKey:        os.Getenv("OPENAI_API_KEY"),
		OpenAIModel:         get("OPENAI_MODEL", "gpt-4.1-mini"),
		OpenAIBaseURL:       get("OPENAI_BASE_URL", "https://api.openai.com/v1"),
		ExpoPushAccessToken: os.Getenv("EXPO_PUSH_ACCESS_TOKEN"),
		TrustProxyHeaders:   getBool("TRUST_PROXY_HEADERS", false),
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
	if c.MailDriver != "log" && c.MailDriver != "smtp" {
		errs = append(errs, "MAIL_DRIVER must be log or smtp")
	}
	if c.MailDriver == "smtp" && c.SMTPHost == "" {
		errs = append(errs, "SMTP_HOST is required when MAIL_DRIVER=smtp")
	}
	if c.IsProduction() && c.MailDriver == "log" {
		errs = append(errs, "MAIL_DRIVER=log (dev mailer) is not allowed in production")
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
	return fmt.Sprintf("env=%s addr=%s mail=%s ai_configured=%t model=%s", c.Env, c.HTTPAddr, c.MailDriver, c.AIConfigured(), c.OpenAIModel)
}
