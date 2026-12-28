package middleware

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/httpx"
)

type stubVerifier struct {
	p   Principal
	err error
}

func (s stubVerifier) VerifyAccess(token string) (Principal, error) {
	if s.err != nil {
		return Principal{}, s.err
	}
	return s.p, nil
}

type stubChecker struct {
	verified bool
	err      error
}

func (s stubChecker) CheckSession(context.Context, uuid.UUID, uuid.UUID) (bool, error) {
	return s.verified, s.err
}

func TestAuthenticateAndRequireVerified(t *testing.T) {
	uid := uuid.New()
	sid := uuid.New()
	okHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if MustUserID(r.Context()) != uid {
			t.Fatalf("MustUserID = %v, want %v", MustUserID(r.Context()), uid)
		}
		w.WriteHeader(http.StatusOK)
	})

	// Missing bearer header
	rec := httptest.NewRecorder()
	Authenticate(stubVerifier{})(okHandler).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	if rec.Code != http.StatusUnauthorized {
		t.Errorf("missing header code = %d, want 401", rec.Code)
	}

	// Invalid token
	rec = httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer bad")
	Authenticate(stubVerifier{err: httpx.ErrUnauthenticated})(okHandler).ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Errorf("invalid token code = %d, want 401", rec.Code)
	}

	// Valid token + verified
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer good")
	Authenticate(stubVerifier{p: Principal{UserID: uid, SessionID: sid}})(
		RequireSession(stubChecker{verified: true})(RequireVerified(okHandler)),
	).ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Errorf("verified code = %d, want 200", rec.Code)
	}

	// Unverified
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/", nil).WithContext(WithPrincipal(context.Background(), Principal{UserID: uid}))
	RequireSession(stubChecker{verified: false})(RequireVerified(okHandler)).ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Errorf("unverified code = %d, want 403", rec.Code)
	}

	// Checker error
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/", nil).WithContext(WithPrincipal(context.Background(), Principal{UserID: uid}))
	RequireSession(stubChecker{err: errors.New("db down")})(RequireVerified(okHandler)).ServeHTTP(rec, req)
	if rec.Code != http.StatusInternalServerError {
		t.Errorf("checker err code = %d, want 500", rec.Code)
	}
}

func TestRequestIDRecovererAccessLogSecurityAndHelpers(t *testing.T) {
	// RequestID: invalid UUID replaced, valid UUID preserved
	validID := uuid.NewString()
	var gotID string
	h := RequestID(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotID = httpx.RequestID(r.Context())
	}))
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("X-Request-ID", "not-a-uuid")
	h.ServeHTTP(rec, req)
	if _, err := uuid.Parse(gotID); err != nil {
		t.Errorf("expected generated UUID, got %q", gotID)
	}

	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("X-Request-ID", validID)
	h.ServeHTTP(rec, req)
	if gotID != validID || rec.Header().Get("X-Request-ID") != validID {
		t.Errorf("validID not preserved: got %q", gotID)
	}

	// Recoverer catches panic
	rec = httptest.NewRecorder()
	Recoverer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { panic("boom") })).
		ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	if rec.Code != http.StatusInternalServerError {
		t.Errorf("Recoverer code = %d, want 500", rec.Code)
	}

	// Recoverer re-panics http.ErrAbortHandler
	func() {
		defer func() {
			if r := recover(); r != http.ErrAbortHandler {
				t.Fatalf("expected ErrAbortHandler, got %v", r)
			}
		}()
		Recoverer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { panic(http.ErrAbortHandler) })).
			ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/", nil))
	}()

	// AccessLog + statusWriter + SecurityHeaders
	r := chi.NewRouter()
	r.Use(SecurityHeaders, AccessLog(nil))
	r.Get("/ping", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusAccepted)
		if fl, ok := w.(http.Flusher); ok {
			fl.Flush()
		}
		if uw, ok := w.(interface{ Unwrap() http.ResponseWriter }); ok && uw.Unwrap() == nil {
			t.Fatal("Unwrap() returned nil")
		}
	})
	rec = httptest.NewRecorder()
	httpsReq := httptest.NewRequest(http.MethodGet, "/ping", nil)
	httpsReq.Header.Set("X-Forwarded-Proto", "https")
	r.ServeHTTP(rec, httpsReq)
	if rec.Code != http.StatusAccepted || rec.Header().Get("X-Frame-Options") != "DENY" ||
		rec.Header().Get("Strict-Transport-Security") == "" || rec.Header().Get("Permissions-Policy") == "" {
		t.Errorf("code=%d X-Frame-Options=%q HSTS=%q", rec.Code, rec.Header().Get("X-Frame-Options"), rec.Header().Get("Strict-Transport-Security"))
	}

	// ClientIP & setRetryAfter
	req = httptest.NewRequest(http.MethodGet, "/", nil)
	req.RemoteAddr = "1.2.3.4:5678"
	req.Header.Set("X-Forwarded-For", "9.9.9.9, 8.8.8.8")
	if got := ClientIP(req, false); got != "1.2.3.4" {
		t.Errorf("ClientIP(false) = %q", got)
	}
	if got := ClientIP(req, true); got != "9.9.9.9" {
		t.Errorf("ClientIP(true) = %q", got)
	}
	req.RemoteAddr = "raw-addr"
	if got := ClientIP(req, false); got != "raw-addr" {
		t.Errorf("ClientIP(raw) = %q", got)
	}

	rec = httptest.NewRecorder()
	setRetryAfter(rec, 12)
	if rec.Header().Get("Retry-After") != "12" {
		t.Errorf("Retry-After = %q", rec.Header().Get("Retry-After"))
	}
}
