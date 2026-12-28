// Package jobs contains periodic background jobs run by cmd/worker. A Redis lock ensures only one worker
// instance runs each job per interval.
package jobs

import (
	"context"
	"log/slog"
	"time"

	"github.com/redis/go-redis/v9"

	"github.com/nutriq/backend/internal/database/db"
)

type Job struct {
	Name     string
	Interval time.Duration
	Run      func(ctx context.Context) error
}

// Runner executes jobs on their interval, guarded by a Redis SET NX lock.
type Runner struct {
	Redis *redis.Client
	Jobs  []Job
}

func (r Runner) Start(ctx context.Context) {
	for _, j := range r.Jobs {
		go r.loop(ctx, j)
	}
	<-ctx.Done()
}

func (r Runner) loop(ctx context.Context, j Job) {
	t := time.NewTicker(j.Interval)
	defer t.Stop()
	r.runOnce(ctx, j)
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			r.runOnce(ctx, j)
		}
	}
}

func (r Runner) runOnce(ctx context.Context, j Job) {
	if r.Redis != nil {
		ok, err := r.Redis.SetNX(ctx, "lock:job:"+j.Name, "1", j.Interval-time.Second).Result()
		if err != nil {
			slog.WarnContext(ctx, "job lock unavailable", "job", j.Name, "err", err)
			return
		}
		if !ok {
			return
		}
	}
	start := time.Now()
	if err := j.Run(ctx); err != nil {
		slog.ErrorContext(ctx, "job failed", "job", j.Name, "err", err)
		return
	}
	slog.InfoContext(ctx, "job done", "job", j.Name, "duration_ms", time.Since(start).Milliseconds())
}

// CleanupAuth deletes expired refresh tokens and stale one-time codes.
func CleanupAuth(q *db.Queries) Job {
	return Job{Name: "cleanup_auth", Interval: time.Hour, Run: func(ctx context.Context) error {
		n1, err := q.DeleteExpiredRefreshTokens(ctx)
		if err != nil {
			return err
		}
		n2, err := q.DeleteStaleAuthCodes(ctx)
		if err != nil {
			return err
		}
		n3, err := q.DeleteStalePasswordResetTokens(ctx)
		if err != nil {
			return err
		}
		slog.InfoContext(ctx, "auth cleanup", "refresh_tokens_deleted", n1, "codes_deleted", n2, "reset_tokens_deleted", n3)
		return nil
	}}
}

// PurgeAnalytics deletes raw product analytics older than the retention period.
func PurgeAnalytics(purge func(ctx context.Context, retention time.Duration) (int64, error), retention time.Duration) Job {
	return Job{Name: "purge_analytics", Interval: 24 * time.Hour, Run: func(ctx context.Context) error {
		n, err := purge(ctx, retention)
		if err == nil && n > 0 {
			slog.InfoContext(ctx, "analytics purged", "rows", n)
		}
		return err
	}}
}
