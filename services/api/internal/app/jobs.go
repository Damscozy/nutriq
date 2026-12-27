package app

import (
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/nutriq/backend/internal/config"
	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods"
	"github.com/nutriq/backend/internal/jobs"
	"github.com/nutriq/backend/internal/productanalytics"
	"github.com/nutriq/backend/internal/subscriptions"
)

// Jobs are the background jobs. cmd/worker runs them, or cmd/api itself when there is no Redis (REDIS_URL=none).
func Jobs(cfg config.Config, pool *pgxpool.Pool) []jobs.Job {
	q, tx := db.New(pool), database.PoolTx{Pool: pool}
	importer := foods.Importer{Q: q, Tx: tx}
	subs := &subscriptions.Service{Q: q, Tx: tx, WebhookConfigured: cfg.RevenueCat.WebhookConfigured(),
		AcceptSandbox: cfg.RevenueCat.AcceptSandbox, AIEnabled: cfg.AIConfigured()}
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
