// Command worker runs background jobs (auth cleanup, queued food imports; push notifications for server-side events in later phases).
package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/redis/go-redis/v9"

	"github.com/nutriq/backend/internal/config"
	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods"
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
	pool, err := database.Connect(ctx, cfg.DatabaseURL)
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

	q := db.New(pool)
	slog.Info("worker started")
	importer := foods.Importer{Q: q, Tx: database.PoolTx{Pool: pool}}
	importJob := jobs.Job{Name: "food_imports", Interval: 15 * time.Second, Run: importer.Tick}
	jobs.Runner{Redis: rdb, Jobs: []jobs.Job{jobs.CleanupAuth(q), importJob}}.Start(ctx)
	slog.Info("worker stopped")
}
