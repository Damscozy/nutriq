package productanalytics

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestReuseKeepsOnlySlowReports(t *testing.T) {
	r, ctx := NewReports(), context.Background()
	var made atomic.Int32
	build := func(took time.Duration) func(context.Context) (int32, error) {
		return func(context.Context) (int32, error) { time.Sleep(took); return made.Add(1), nil }
	}
	for want := int32(1); want <= 2; want++ {
		if got, _ := reuse(ctx, r, "quick", 30, build(0)); got != want {
			t.Fatalf("a quick report must be fresh: got %d, want %d", got, want)
		}
	}
	made.Store(0)
	var wg sync.WaitGroup
	for range 5 {
		wg.Go(func() {
			if got, err := reuse(ctx, r, "slow", 30, build(quick+20*time.Millisecond)); got != 1 || err != nil {
				t.Errorf("people asking together must share one report: got %d, %v", got, err)
			}
		})
	}
	wg.Wait()
	if got, _ := reuse(ctx, r, "slow", 30, build(0)); got != 1 {
		t.Errorf("a slow report must be reused: got %d", got)
	}
	if got, _ := reuse(ctx, r, "slow", 7, build(0)); got != 2 {
		t.Errorf("another period is another report: got %d", got)
	}
}

func TestReuseDoesNotKeepFailures(t *testing.T) {
	r, ctx := NewReports(), context.Background()
	failed := errors.New("failed")
	if _, err := reuse(ctx, r, "x", 1, func(context.Context) (int, error) { time.Sleep(quick + 20*time.Millisecond); return 0, failed }); !errors.Is(err, failed) {
		t.Fatalf("err = %v", err)
	}
	if got, err := reuse(ctx, r, "x", 1, func(context.Context) (int, error) { return 7, nil }); got != 7 || err != nil {
		t.Errorf("got %d, %v", got, err)
	}
}

// The person closed the page. The report is still finished, so it is there when they come back.
func TestReuseFinishesAfterTheCallerLeft(t *testing.T) {
	r := NewReports()
	ctx, leave := context.WithCancel(context.Background())
	started, finished := make(chan bool), make(chan error, 1)
	go func() {
		<-started
		leave()
	}()
	_, err := reuse(ctx, r, "x", 1, func(ctx context.Context) (int, error) {
		close(started)
		time.Sleep(quick + 20*time.Millisecond)
		finished <- ctx.Err()
		return 1, nil
	})
	if !errors.Is(err, context.Canceled) {
		t.Errorf("err = %v", err)
	}
	if err := <-finished; err != nil {
		t.Errorf("the report was stopped: %v", err)
	}
}
