package logging

import (
	"log/slog"
	"testing"
)

func TestSetup(t *testing.T) {
	orig := slog.Default()
	t.Cleanup(func() { slog.SetDefault(orig) })

	for _, tc := range []struct {
		level  string
		pretty bool
	}{
		{"debug", false},
		{"info", true},
		{"warn", false},
		{"error", true},
		{"unknown", false},
	} {
		l := Setup(tc.level, tc.pretty)
		if l == nil {
			t.Fatalf("Setup(%q, %v) returned nil", tc.level, tc.pretty)
		}
		if slog.Default() != l {
			t.Fatalf("Setup(%q, %v) did not set default logger", tc.level, tc.pretty)
		}
	}
}
