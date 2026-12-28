// Package ratelimit implements fixed-window rate limiting backed by Redis or memory.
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

// maxCounts bounds Memory: once this many keys are held, expired ones are dropped.
const maxCounts = 10_000

// Memory is an in-process limiter for tests and for a single API instance without Redis.
type Memory struct {
	mu      sync.Mutex
	counts  map[string]count
	sweepAt int
}

type count struct {
	n       int
	expires int64
}

func NewMemory() *Memory { return &Memory{counts: map[string]count{}, sweepAt: maxCounts} }

func (m *Memory) Allow(_ context.Context, key string, limit int, window time.Duration) (bool, int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	now, secs := time.Now().Unix(), int64(window.Seconds())
	if len(m.counts) >= m.sweepAt {
		for k, c := range m.counts {
			if c.expires <= now {
				delete(m.counts, k)
			}
		}
		m.sweepAt = max(maxCounts, 2*len(m.counts)) // keeps sweeps rare when most keys are still live
	}
	bucket := now / secs
	k := fmt.Sprintf("%s:%d", key, bucket)
	c := count{n: m.counts[k].n + 1, expires: (bucket + 1) * secs}
	m.counts[k] = c
	return c.n <= limit, int(c.expires - now), nil
}
