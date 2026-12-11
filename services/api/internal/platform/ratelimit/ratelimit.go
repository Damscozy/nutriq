// Package ratelimit implements fixed-window rate limiting backed by Redis.
package ratelimit

import (
	"context"
	"fmt"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
)

type Limiter interface {
	// Allow increments the counter for key and reports whether it is within limit, plus seconds until reset.
	Allow(ctx context.Context, key string, limit int, window time.Duration) (bool, int, error)
}

type Redis struct{ Client *redis.Client }

func (l Redis) Allow(ctx context.Context, key string, limit int, window time.Duration) (bool, int, error) {
	bucket := time.Now().Unix() / int64(window.Seconds())
	k := fmt.Sprintf("rl:%s:%d", key, bucket)
	pipe := l.Client.TxPipeline()
	incr := pipe.Incr(ctx, k)
	pipe.Expire(ctx, k, window)
	if _, err := pipe.Exec(ctx); err != nil {
		return true, 0, err
	}
	reset := int(window.Seconds()) - int(time.Now().Unix()%int64(window.Seconds()))
	return incr.Val() <= int64(limit), reset, nil
}

// Memory is an in-process limiter for tests and single-instance development without Redis.
type Memory struct {
	mu     sync.Mutex
	counts map[string]int
}

func NewMemory() *Memory { return &Memory{counts: map[string]int{}} }

func (m *Memory) Allow(_ context.Context, key string, limit int, window time.Duration) (bool, int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	bucket := time.Now().Unix() / int64(window.Seconds())
	k := fmt.Sprintf("%s:%d", key, bucket)
	m.counts[k]++
	reset := int(window.Seconds()) - int(time.Now().Unix()%int64(window.Seconds()))
	return m.counts[k] <= limit, reset, nil
}
