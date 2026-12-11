package middleware

import (
	"context"
	"net/http"
	"strings"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/httpx"
)

// Principal is the authenticated caller, derived only from a verified access token.
type Principal struct {
	UserID    uuid.UUID
	SessionID uuid.UUID
}

type principalKey struct{}

func WithPrincipal(ctx context.Context, p Principal) context.Context {
	return context.WithValue(ctx, principalKey{}, p)
}

func PrincipalFrom(ctx context.Context) (Principal, bool) {
	p, ok := ctx.Value(principalKey{}).(Principal)
	return p, ok
}

// MustUserID returns the authenticated user id; handlers mounted behind Authenticate can rely on it.
func MustUserID(ctx context.Context) uuid.UUID {
	p, _ := PrincipalFrom(ctx)
	return p.UserID
}

// TokenVerifier validates access tokens. Implemented by auth.TokenIssuer.
type TokenVerifier interface {
	VerifyAccess(token string) (Principal, error)
}

// Authenticate requires a valid bearer access token.
func Authenticate(v TokenVerifier) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			h := r.Header.Get("Authorization")
			token, ok := strings.CutPrefix(h, "Bearer ")
			if !ok || token == "" {
				httpx.Fail(w, r, httpx.ErrUnauthenticated)
				return
			}
			p, err := v.VerifyAccess(token)
			if err != nil {
				httpx.Fail(w, r, err)
				return
			}
			next.ServeHTTP(w, r.WithContext(WithPrincipal(r.Context(), p)))
		})
	}
}

// VerificationChecker reports whether a user has verified their email.
type VerificationChecker interface {
	IsEmailVerified(ctx context.Context, userID uuid.UUID) (bool, error)
}

// RequireVerified blocks unverified users with 403 EMAIL_NOT_VERIFIED.
func RequireVerified(c VerificationChecker) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ok, err := c.IsEmailVerified(r.Context(), MustUserID(r.Context()))
			if err != nil {
				httpx.Fail(w, r, err)
				return
			}
			if !ok {
				httpx.Fail(w, r, httpx.NewError(http.StatusForbidden, httpx.CodeEmailNotVerified, "Please verify your email address to continue."))
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
