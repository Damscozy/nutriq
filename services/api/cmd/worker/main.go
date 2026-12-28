// Command worker runs background jobs (auth cleanup, queued food imports, subscription webhook retries; push notifications for server-side events in later phases).
package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"github.com/redis/go-redis/v9"

	"github.com/nutriq/backend/internal/app"
	"github.com/nutriq/backend/internal/config"
	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/health"
	"github.com/nutriq/backend/internal/jobs"
	"github.com/nutriq/backend/internal/logging"
)

func main() {
	cfg, err := config.Load()
	logging.Setup(cfg.LogLevel, cfg.Env == "development")
	if err != nil {
		slog.Error("invalid configuration", "err", err)
		os.Exit(1)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	rec := health.New()
	pool, err := database.Connect(ctx, cfg.DatabaseURL, rec)
	if err != nil {
		slog.Error("database connection failed", "err", err)
		os.Exit(1)
	}
	defer pool.Close()
	ropts, err := redis.ParseURL(cfg.RedisURL)
	if err != nil {
		slog.Error("invalid REDIS_URL", "err", err)
		os.Exit(1)
	}
	rdb := redis.NewClient(ropts)
	defer rdb.Close()

	slog.Info("worker started")
	tx := database.PoolTx{Pool: pool}
	go rec.Run(ctx, tx)
	m := app.Mailer(cfg, rec)
	jobs.Runner{Redis: rdb, Jobs: app.Jobs(cfg, pool, m, rec)}.Start(ctx)
	m.Wait()
	if err := rec.Flush(context.Background(), tx); err != nil {
		slog.Warn("last health counts not written", "err", err)
	}
	slog.Info("worker stopped")
}
