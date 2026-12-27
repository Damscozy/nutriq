// Command api serves the NutriQ REST API.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/redis/go-redis/v9"

	"github.com/nutriq/backend/internal/app"
	"github.com/nutriq/backend/internal/config"
	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/foods"
	"github.com/nutriq/backend/internal/jobs"
	"github.com/nutriq/backend/internal/logging"
	"github.com/nutriq/backend/internal/notifications/mailer"
	"github.com/nutriq/backend/internal/platform/ratelimit"
)

func main() {
	// `api healthcheck` lets container runtimes probe readiness without a shell or curl in the image.
	if len(os.Args) > 1 && os.Args[1] == "healthcheck" {
		os.Exit(healthcheck())
	}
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
	if cfg.AutoMigrate {
		if err := database.Migrate(ctx, pool); err != nil {
			slog.Error("migration failed", "err", err)
			os.Exit(1)
		}
		if cfg.Env == "development" { // deployed servers run cmd/seed once instead of on every start
			if n, err := foods.Seed(ctx, db.New(pool)); err != nil {
				slog.Error("seeding foods failed", "err", err)
			} else {
				slog.Info("food catalogue seeded", "foods", n)
			}
		}
	}

	var rdb *redis.Client
	var limiter ratelimit.Limiter = ratelimit.NewMemory()
	if cfg.RedisURL == config.NoRedis {
		// One instance and no separate worker: this process also runs the background jobs.
		go jobs.Runner{Jobs: app.Jobs(cfg, pool)}.Start(ctx)
	} else {
		ropts, err := redis.ParseURL(cfg.RedisURL)
		if err != nil {
			slog.Error("invalid REDIS_URL", "err", err)
			os.Exit(1)
		}
		rdb = redis.NewClient(ropts)
		defer rdb.Close()
		limiter = ratelimit.Redis{Client: rdb}
	}

	var m mailer.Mailer = mailer.Log{}
	switch cfg.MailDriver {
	case "ensend":
		m = mailer.Ensend{APIKey: cfg.EnsendAPIKey, From: cfg.MailFrom}
	case "smtp":
		m = mailer.SMTP{Host: cfg.SMTPHost, Port: cfg.SMTPPort, Username: cfg.SMTPUsername, Password: cfg.SMTPPassword, From: cfg.MailFrom}
	default:
		slog.Warn("DEV MAILER active: verification and reset codes are printed to this log, not emailed")
	}
	if !cfg.AIConfigured() {
		slog.Warn("OPENAI_API_KEY not set: AI assistant endpoints will return 503 AI_NOT_CONFIGURED")
	}

	a := app.New(app.Deps{Config: cfg, Pool: pool, Redis: rdb, Limiter: limiter, Mailer: m})
	srv := &http.Server{
		Addr: cfg.HTTPAddr, Handler: a.Router,
		ReadHeaderTimeout: 10 * time.Second, ReadTimeout: 30 * time.Second, IdleTimeout: 120 * time.Second,
		// No WriteTimeout: SSE assistant responses stream for longer; handlers bound their own work.
	}
	go func() {
		slog.Info("api listening", "config", cfg.String())
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("server error", "err", err)
			stop()
		}
	}()
	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
	slog.Info("api stopped")
}

func healthcheck() int {
	addr := os.Getenv("HTTP_ADDR")
	if addr == "" {
		addr = ":8080"
	}
	if strings.HasPrefix(addr, ":") {
		addr = "127.0.0.1" + addr
	}
	c := http.Client{Timeout: 3 * time.Second}
	res, err := c.Get("http://" + addr + "/ready")
	if err != nil {
		return 1
	}
	_ = res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return 1
	}
	return 0
}
