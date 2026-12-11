package middleware

import (
	"log/slog"
	"net/http"
	"time"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/platform/ratelimit"
)

var errRateLimited = httpx.NewError(http.StatusTooManyRequests, httpx.CodeRateLimited, "Too many requests. Please slow down.")

// RateLimitByIP limits requests per client IP (used for public auth endpoints).
func RateLimitByIP(l ratelimit.Limiter, name string, limit int, window time.Duration, trustProxy bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			key := name + ":ip:" + ClientIP(r, trustProxy)
			if !allow(w, r, l, key, limit, window) {
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// RateLimitByUser limits requests per authenticated user. Must run after Authenticate.
func RateLimitByUser(l ratelimit.Limiter, name string, limit int, window time.Duration) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			key := name + ":user:" + MustUserID(r.Context()).String()
			if !allow(w, r, l, key, limit, window) {
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func allow(w http.ResponseWriter, r *http.Request, l ratelimit.Limiter, key string, limit int, window time.Duration) bool {
	ok, reset, err := l.Allow(r.Context(), key, limit, window)
	if err != nil {
		// Fail open: an unavailable Redis must not take the API down. Logged for alerting.
		slog.WarnContext(r.Context(), "rate limiter unavailable", "err", err)
		return true
	}
	if !ok {
		setRetryAfter(w, reset)
		httpx.Fail(w, r, errRateLimited)
		return false
	}
	return true
}
