package productanalytics

import (
	"context"
	"fmt"
	"sync"
	"time"

	"golang.org/x/sync/singleflight"
)

const (
	// quick is how long a report may take and still be made fresh for every request.
	quick = 250 * time.Millisecond
	// reuseFactor keeps a slower report for this many times as long as it took, so the dashboard's polling can never
	// keep the database busy for more than a small part of the time.
	reuseFactor = 20
	maxReuse    = 15 * time.Minute
	// reportTimeout bounds a report, which is finished for the next request even when the one that asked has gone.
	reportTimeout = 2 * time.Minute
)

// Reports keeps the dashboard's slow reports for a short while. A nil Reports keeps nothing.
type Reports struct {
	mu     sync.Mutex
	kept   map[string]kept
	flight singleflight.Group
}

type kept struct {
	report any
	until  time.Time
}

func NewReports() *Reports { return &Reports{kept: map[string]kept{}} }

// reuse returns the report made earlier for this name and these arguments, or makes it. People who ask at the same time
// share one. The result is shared too, so callers must not change it.
func reuse[T any](ctx context.Context, r *Reports, name string, args any, build func(context.Context) (T, error)) (T, error) {
	if r == nil {
		return build(ctx)
	}
	key := fmt.Sprintf("%s %v", name, args)
	r.mu.Lock()
	k, ok := r.kept[key]
	r.mu.Unlock()
	if ok && time.Now().Before(k.until) {
		return k.report.(T), nil
	}
	done := r.flight.DoChan(key, func() (any, error) {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), reportTimeout)
		defer cancel()
		start := time.Now()
		v, err := build(ctx)
		if took := time.Since(start); err == nil && took > quick {
			r.keep(key, v, min(took*reuseFactor, maxReuse))
		}
		return v, err
	})
	var none T
	select {
	case res := <-done:
		if res.Err != nil {
			return none, res.Err
		}
		return res.Val.(T), nil
	case <-ctx.Done():
		return none, ctx.Err()
	}
}

func (r *Reports) keep(key string, report any, d time.Duration) {
	now := time.Now()
	r.mu.Lock()
	defer r.mu.Unlock()
	for k, v := range r.kept {
		if now.After(v.until) {
			delete(r.kept, k)
		}
	}
	r.kept[key] = kept{report, now.Add(d)}
}
