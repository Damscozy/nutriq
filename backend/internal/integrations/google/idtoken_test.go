package google

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"math/big"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

// TestServer serves a JWKS for a generated key, so tests never need Google.
type TestServer struct {
	*httptest.Server
	Key   *rsa.PrivateKey
	Kid   string
	Calls atomic.Int32
}

func newTestServer(t *testing.T) *TestServer {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	ts := &TestServer{Key: key, Kid: "test-kid"}
	ts.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ts.Calls.Add(1)
		w.Header().Set("Cache-Control", "public, max-age=600")
		_ = json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{{
			"kid": ts.Kid, "kty": "RSA", "alg": "RS256", "use": "sig",
			"n": base64.RawURLEncoding.EncodeToString(key.N.Bytes()),
			"e": base64.RawURLEncoding.EncodeToString(big.NewInt(int64(key.E)).Bytes()),
		}}})
	}))
	t.Cleanup(ts.Close)
	return ts
}

func sign(t *testing.T, key *rsa.PrivateKey, kid string, c jwt.MapClaims) string {
	t.Helper()
	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, c)
	tok.Header["kid"] = kid
	s, err := tok.SignedString(key)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func baseClaims(now time.Time) jwt.MapClaims {
	return jwt.MapClaims{"iss": "https://accounts.google.com", "aud": "client-1.apps.googleusercontent.com",
		"sub": "1234567890", "email": "Ada@Example.com", "email_verified": true, "name": "Ada Obi",
		"iat": now.Unix(), "exp": now.Add(time.Hour).Unix()}
}

func TestVerify(t *testing.T) {
	ts := newTestServer(t)
	now := time.Now()
	v := &Verifier{ClientIDs: []string{"client-1.apps.googleusercontent.com"}, JWKSURL: ts.URL, HTTP: ts.Client()}

	id, err := v.Verify(context.Background(), sign(t, ts.Key, ts.Kid, baseClaims(now)))
	if err != nil {
		t.Fatalf("valid token rejected: %v", err)
	}
	if id.Subject != "1234567890" || id.Email != "ada@example.com" || !id.EmailVerified || id.Name != "Ada Obi" {
		t.Fatalf("identity = %+v", id)
	}

	other, _ := rsa.GenerateKey(rand.Reader, 2048)
	mutate := func(f func(c jwt.MapClaims)) string {
		c := baseClaims(now)
		f(c)
		return sign(t, ts.Key, ts.Kid, c)
	}
	bad := map[string]string{
		"wrong audience":    mutate(func(c jwt.MapClaims) { c["aud"] = "someone-else" }),
		"wrong issuer":      mutate(func(c jwt.MapClaims) { c["iss"] = "https://evil.example" }),
		"expired":           mutate(func(c jwt.MapClaims) { c["exp"] = now.Add(-time.Hour).Unix() }),
		"no expiry":         mutate(func(c jwt.MapClaims) { delete(c, "exp") }),
		"issued in future":  mutate(func(c jwt.MapClaims) { c["iat"] = now.Add(time.Hour).Unix() }),
		"empty subject":     mutate(func(c jwt.MapClaims) { c["sub"] = "" }),
		"forged signature":  sign(t, other, ts.Kid, baseClaims(now)),
		"unknown key id":    sign(t, ts.Key, "unknown", baseClaims(now)),
		"garbage":           "not-a-jwt",
		"hs256 not allowed": hs256(t),
	}
	for name, tok := range bad {
		if _, err := v.Verify(context.Background(), tok); !errors.Is(err, ErrInvalidToken) {
			t.Errorf("%s: err = %v, want ErrInvalidToken", name, err)
		}
	}

	// String "true" is accepted for email_verified; false is reported as unverified.
	id, err = v.Verify(context.Background(), mutate(func(c jwt.MapClaims) { c["email_verified"] = "false" }))
	if err != nil || id.EmailVerified {
		t.Fatalf("unverified email: %+v %v", id, err)
	}

	// Keys are cached (one fetch for the valid tokens; unknown kids refresh at most once a minute).
	if n := ts.Calls.Load(); n > 2 {
		t.Errorf("JWKS fetched %d times", n)
	}
}

func hs256(t *testing.T) string {
	s, err := jwt.NewWithClaims(jwt.SigningMethodHS256, baseClaims(time.Now())).SignedString([]byte("secret"))
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestNotConfiguredAndKeysUnavailable(t *testing.T) {
	if _, err := (&Verifier{}).Verify(context.Background(), "x"); !errors.Is(err, ErrNotConfigured) {
		t.Fatalf("err = %v", err)
	}
	ts := newTestServer(t)
	tok := sign(t, ts.Key, ts.Kid, baseClaims(time.Now()))
	ts.Close()
	v := &Verifier{ClientIDs: []string{"client-1.apps.googleusercontent.com"}, JWKSURL: ts.URL, HTTP: &http.Client{Timeout: time.Second}}
	if _, err := v.Verify(context.Background(), tok); !errors.Is(err, ErrKeysUnavailable) {
		t.Fatalf("err = %v, want ErrKeysUnavailable", err)
	}
}
