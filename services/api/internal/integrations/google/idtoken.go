// Package google verifies Google Sign-In ID tokens on the backend. The mobile app only forwards the ID token it
// received from Google; every identity claim is taken from the verified token, never from the client.
//
// Checks: RS256 signature against Google's published keys (JWKS, cached), issuer (accounts.google.com),
// audience (one of GOOGLE_CLIENT_IDS), expiry and issued-at (with small clock skew), and a verified email.
package google

import (
	"context"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

// DefaultJWKSURL is Google's OAuth 2.0 signing key set.
const DefaultJWKSURL = "https://www.googleapis.com/oauth2/v3/certs"

var (
	// ErrInvalidToken means the token failed verification. Callers should not reveal which check failed.
	ErrInvalidToken = errors.New("google: invalid id token")
	// ErrNotConfigured means no Google client IDs are configured.
	ErrNotConfigured = errors.New("google: sign-in not configured")
	// ErrKeysUnavailable means Google's signing keys could not be fetched.
	ErrKeysUnavailable = errors.New("google: signing keys unavailable")
)

var validIssuers = []string{"accounts.google.com", "https://accounts.google.com"}

// Identity is the verified subset of claims NutriQ uses.
type Identity struct {
	Subject       string
	Email         string
	EmailVerified bool
	Name          string
}

type claims struct {
	Email         string `json:"email"`
	EmailVerified any    `json:"email_verified"` // Google sends a bool; older tokens used the string "true"
	Name          string `json:"name"`
	jwt.RegisteredClaims
}

// Verifier validates ID tokens. It is safe for concurrent use.
type Verifier struct {
	ClientIDs []string
	JWKSURL   string
	HTTP      *http.Client
	Now       func() time.Time

	mu        sync.Mutex
	keys      map[string]*rsa.PublicKey
	expires   time.Time
	lastFetch time.Time
}

func NewVerifier(clientIDs []string) *Verifier {
	return &Verifier{ClientIDs: clientIDs, JWKSURL: DefaultJWKSURL, HTTP: &http.Client{Timeout: 5 * time.Second}}
}

// Configured reports whether at least one client ID is set.
func (v *Verifier) Configured() bool { return v != nil && len(v.ClientIDs) > 0 }

func (v *Verifier) now() time.Time {
	if v.Now != nil {
		return v.Now()
	}
	return time.Now()
}

// Verify checks the token and returns the verified identity.
func (v *Verifier) Verify(ctx context.Context, idToken string) (Identity, error) {
	if !v.Configured() {
		return Identity{}, ErrNotConfigured
	}
	if idToken == "" || len(idToken) > 8192 {
		return Identity{}, ErrInvalidToken
	}
	var c claims
	var keyErr error
	_, err := jwt.ParseWithClaims(idToken, &c, func(t *jwt.Token) (any, error) {
		kid, _ := t.Header["kid"].(string)
		k, err := v.key(ctx, kid)
		if err != nil {
			keyErr = err
		}
		return k, err
	},
		jwt.WithValidMethods([]string{"RS256"}),
		jwt.WithTimeFunc(v.now),
		jwt.WithLeeway(30*time.Second),
		jwt.WithExpirationRequired(),
		jwt.WithIssuedAt(),
	)
	if errors.Is(keyErr, ErrKeysUnavailable) {
		return Identity{}, ErrKeysUnavailable
	}
	if err != nil {
		return Identity{}, ErrInvalidToken
	}
	if !contains(validIssuers, c.Issuer) || !audienceOK(c.Audience, v.ClientIDs) || c.Subject == "" {
		return Identity{}, ErrInvalidToken
	}
	verified := false
	switch ev := c.EmailVerified.(type) {
	case bool:
		verified = ev
	case string:
		verified = ev == "true"
	}
	return Identity{Subject: c.Subject, Email: strings.ToLower(strings.TrimSpace(c.Email)), EmailVerified: verified, Name: c.Name}, nil
}

func audienceOK(aud jwt.ClaimStrings, allowed []string) bool {
	for _, a := range aud {
		if contains(allowed, a) {
			return true
		}
	}
	return false
}

func contains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

// key returns the public key for kid, refreshing the cached key set when it expired or kid is unknown (Google
// rotates keys). Unknown-kid refreshes are limited to one per minute.
func (v *Verifier) key(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	v.mu.Lock()
	defer v.mu.Unlock()
	now := v.now()
	if k, ok := v.keys[kid]; ok && now.Before(v.expires) {
		return k, nil
	}
	if v.keys == nil || now.After(v.expires) || now.Sub(v.lastFetch) > time.Minute {
		if err := v.fetch(ctx); err != nil {
			if k, ok := v.keys[kid]; ok {
				return k, nil // keep using a known key while Google is unreachable
			}
			return nil, err
		}
	}
	if k, ok := v.keys[kid]; ok {
		return k, nil
	}
	return nil, ErrInvalidToken
}

func (v *Verifier) fetch(ctx context.Context) error {
	v.lastFetch = v.now()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, v.JWKSURL, nil)
	if err != nil {
		return ErrKeysUnavailable
	}
	resp, err := v.HTTP.Do(req)
	if err != nil {
		return fmt.Errorf("%w: %v", ErrKeysUnavailable, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("%w: status %d", ErrKeysUnavailable, resp.StatusCode)
	}
	var set struct {
		Keys []struct {
			Kid string `json:"kid"`
			Kty string `json:"kty"`
			Alg string `json:"alg"`
			N   string `json:"n"`
			E   string `json:"e"`
		} `json:"keys"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(nil, resp.Body, 1<<20)).Decode(&set); err != nil {
		return fmt.Errorf("%w: %v", ErrKeysUnavailable, err)
	}
	keys := map[string]*rsa.PublicKey{}
	for _, k := range set.Keys {
		if k.Kty != "RSA" {
			continue
		}
		nb, err1 := base64.RawURLEncoding.DecodeString(k.N)
		eb, err2 := base64.RawURLEncoding.DecodeString(k.E)
		if err1 != nil || err2 != nil || len(eb) > 4 {
			continue
		}
		e := 0
		for _, b := range eb {
			e = e<<8 | int(b)
		}
		keys[k.Kid] = &rsa.PublicKey{N: new(big.Int).SetBytes(nb), E: e}
	}
	if len(keys) == 0 {
		return fmt.Errorf("%w: empty key set", ErrKeysUnavailable)
	}
	v.keys = keys
	v.expires = v.now().Add(maxAge(resp.Header.Get("Cache-Control")))
	return nil
}

// maxAge reads Cache-Control max-age, defaulting to one hour and capping at one day.
func maxAge(cc string) time.Duration {
	for _, part := range strings.Split(cc, ",") {
		if s, ok := strings.CutPrefix(strings.TrimSpace(part), "max-age="); ok {
			if n, err := strconv.Atoi(s); err == nil && n > 0 {
				return min(time.Duration(n)*time.Second, 24*time.Hour)
			}
		}
	}
	return time.Hour
}
