// Package googletest serves a locally generated Google-style JWKS and signs ID tokens with it, so sign-in can be
// tested end to end without contacting Google. Test-only: never imported by production code.
package googletest

import (
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"math/big"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"github.com/nutriq/backend/internal/integrations/google"
)

const ClientID = "test-client.apps.googleusercontent.com"

type Server struct {
	*httptest.Server
	Key *rsa.PrivateKey
	Kid string
}

func New(t *testing.T) *Server {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	s := &Server{Key: key, Kid: "googletest"}
	s.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{{
			"kid": s.Kid, "kty": "RSA", "alg": "RS256", "use": "sig",
			"n": base64.RawURLEncoding.EncodeToString(key.N.Bytes()),
			"e": base64.RawURLEncoding.EncodeToString(big.NewInt(int64(key.E)).Bytes()),
		}}})
	}))
	t.Cleanup(s.Close)
	return s
}

// Verifier returns a verifier that trusts this server's key for ClientID.
func (s *Server) Verifier() *google.Verifier {
	return &google.Verifier{ClientIDs: []string{ClientID}, JWKSURL: s.URL, HTTP: s.Client()}
}

// Token signs an ID token for the given subject and email. Extra claims override the defaults.
func (s *Server) Token(t *testing.T, sub, email string, emailVerified bool, extra map[string]any) string {
	t.Helper()
	now := time.Now()
	c := jwt.MapClaims{"iss": "https://accounts.google.com", "aud": ClientID, "sub": sub, "email": email,
		"email_verified": emailVerified, "name": "Google User", "iat": now.Unix(), "exp": now.Add(time.Hour).Unix()}
	for k, v := range extra {
		c[k] = v
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, c)
	tok.Header["kid"] = s.Kid
	out, err := tok.SignedString(s.Key)
	if err != nil {
		t.Fatal(err)
	}
	return out
}
