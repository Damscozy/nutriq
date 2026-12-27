package app

import (
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/nutriq/backend/internal/config"
	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods"
	"github.com/nutriq/backend/internal/jobs"
	"github.com/nutriq/backend/internal/notifications/mailer"
	"github.com/nutriq/backend/internal/productanalytics"
	"github.com/nutriq/backend/internal/subscriptions"
)

// Mailer is the email service from the settings. It sends in the background; call Wait before the process exits.
func Mailer(cfg config.Config) *mailer.Background {
	switch cfg.MailDriver {
	case "ensend":
		return &mailer.Background{Next: mailer.Ensend{APIKey: cfg.EnsendAPIKey, From: cfg.MailFrom}}
	case "smtp":
		return &mailer.Background{Next: mailer.SMTP{Host: cfg.SMTPHost, Port: cfg.SMTPPort, Username: cfg.SMTPUsername, Password: cfg.SMTPPassword, From: cfg.MailFrom}}
	}
	slog.Warn("DEV MAILER active: emails are printed to this log, not delivered")
	return &mailer.Background{Next: mailer.Log{}}
}

// Jobs are the background jobs. cmd/worker runs them, or cmd/api itself when there is no Redis (REDIS_URL=none).
func Jobs(cfg config.Config, pool *pgxpool.Pool, m mailer.Mailer) []jobs.Job {
	q, tx := db.New(pool), database.PoolTx{Pool: pool}
	importer := foods.Importer{Q: q, Tx: tx}
	subs := &subscriptions.Service{Q: q, Tx: tx, WebhookConfigured: cfg.RevenueCat.WebhookConfigured(),
		AcceptSandbox: cfg.RevenueCat.AcceptSandbox, AIEnabled: cfg.AIConfigured(), Mailer: m}
	if cfg.RevenueCat.APIConfigured() {
		subs.Customers = subscriptions.NewRevenueCatClient(cfg.RevenueCat.APIURL, cfg.RevenueCat.SecretAPIKey)
	}
	analytics := productanalytics.Service{Q: q, Tx: tx}
	return []jobs.Job{
		jobs.CleanupAuth(q),
		{Name: "food_imports", Interval: 15 * time.Second, Run: importer.Tick},
		{Name: "subscription_webhook_retry", Interval: time.Minute, Run: subs.RetryWebhooks},
		jobs.PurgeAnalytics(analytics.Purge, cfg.AnalyticsRetention),
	}
}
