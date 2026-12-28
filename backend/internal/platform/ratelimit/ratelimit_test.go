package ratelimit

import (
	"context"
	"fmt"
	"testing"
	"time"
)

func TestMemoryLimitsAndForgets(t *testing.T) {
	m, ctx := NewMemory(), context.Background()
	for i := 1; i <= 3; i++ {
		if ok, reset, _ := m.Allow(ctx, "a", 2, time.Hour); ok != (i <= 2) || reset < 1 {
			t.Fatalf("call %d: ok=%v reset=%d", i, ok, reset)
		}
	}
	for i := range maxCounts {
		m.counts[fmt.Sprint(i)] = count{n: 1, expires: 1}
	}
	if ok, _, _ := m.Allow(ctx, "a", 2, time.Hour); ok {
		t.Fatal("a sweep must keep live counts")
	}
	if len(m.counts) > 2 {
		t.Fatalf("expired counts kept: %d", len(m.counts))
	}
}
