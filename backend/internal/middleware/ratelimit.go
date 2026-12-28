package middleware

import (
	"log/slog"
	"net/http"
	"net/netip"
	"time"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/platform/ratelimit"
)

var errRateLimited = httpx.NewError(http.StatusTooManyRequests, httpx.CodeRateLimited, "Too many requests. Please slow down.")

// RateLimitByIP limits requests per client IP (used for public auth endpoints).
func RateLimitByIP(l ratelimit.Limiter, name string, limit int, window time.Duration, trustProxy bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			key := name + ":ip:" + IPKey(r, trustProxy)
			if !Allow(w, r, l, key, limit, window) {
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
			if !Allow(w, r, l, key, limit, window) {
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// IPKey is the caller's address as a rate limit counts it. One IPv6 customer owns at least a /64, so the whole /64 is
// one caller.
func IPKey(r *http.Request, trustProxy bool) string {
	ip := ClientIP(r, trustProxy)
	a, err := netip.ParseAddr(ip)
	if err != nil || a.Unmap().Is4() {
		return ip
	}
	p, _ := a.WithZone("").Prefix(64)
	return p.String()
}

// Allow counts one request against key. When the limit is used up it answers 429 and returns false.
func Allow(w http.ResponseWriter, r *http.Request, l ratelimit.Limiter, key string, limit int, window time.Duration) bool {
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
