package auth

import (
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/config"
	"github.com/nutriq/backend/internal/httpx"
)

func issuer(now time.Time) TokenIssuer {
	return TokenIssuer{Secret: []byte(strings.Repeat("s", 32)), TTL: 15 * time.Minute, Now: func() time.Time { return now }}
}

func TestAccessTokenRoundTrip(t *testing.T) {
	now := time.Now()
	uid, sid := uuid.New(), uuid.New()
	tok, exp, err := issuer(now).IssueAccess(uid, sid)
	if err != nil || exp.Sub(now) != 15*time.Minute {
		t.Fatalf("issue: %v %v", err, exp)
	}
	p, err := issuer(now.Add(time.Minute)).VerifyAccess(tok)
	if err != nil || p.UserID != uid || p.SessionID != sid {
		t.Fatalf("verify: %v %+v", err, p)
	}
}

func TestAccessTokenExpired(t *testing.T) {
	now := time.Now()
	tok, _, _ := issuer(now).IssueAccess(uuid.New(), uuid.New())
	_, err := issuer(now.Add(16 * time.Minute)).VerifyAccess(tok)
	if httpx.AsError(err).Code != httpx.CodeTokenExpired {
		t.Fatalf("want TOKEN_EXPIRED, got %v", err)
	}
}

func TestAccessTokenRejectsTamperingAndAlgs(t *testing.T) {
	now := time.Now()
	tok, _, _ := issuer(now).IssueAccess(uuid.New(), uuid.New())
	other := TokenIssuer{Secret: []byte(strings.Repeat("x", 32)), TTL: time.Minute}
	if _, err := other.VerifyAccess(tok); httpx.AsError(err).Code != httpx.CodeUnauthenticated {
		t.Fatalf("wrong secret accepted: %v", err)
	}
	none, _ := jwt.NewWithClaims(jwt.SigningMethodNone, jwt.MapClaims{"sub": uuid.NewString(), "typ": "access", "iss": "nutriq",
		"exp": now.Add(time.Hour).Unix()}).SignedString(jwt.UnsafeAllowNoneSignatureType)
	if _, err := issuer(now).VerifyAccess(none); err == nil {
		t.Fatal("alg=none accepted")
	}
	wrongTyp, _ := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{"sub": uuid.NewString(), "sid": uuid.NewString(),
		"typ": "refresh", "iss": "nutriq", "exp": now.Add(time.Hour).Unix()}).SignedString([]byte(strings.Repeat("s", 32)))
	if _, err := issuer(now).VerifyAccess(wrongTyp); err == nil {
		t.Fatal("non-access token accepted")
	}
}

func TestOpaqueTokenAndCodes(t *testing.T) {
	a, ha, _ := NewOpaqueToken()
	b, _, _ := NewOpaqueToken()
	if a == b || len(a) < 40 || string(HashToken(a)) != string(ha) {
		t.Fatal("opaque tokens not random or hash mismatch")
	}
	for i := 0; i < 50; i++ {
		c, _ := NewCode()
		if len(c) != 6 {
			t.Fatalf("code %q", c)
		}
	}
	u := uuid.New()
	if string(HashCode(u, "x", "123456")) == string(HashCode(uuid.New(), "x", "123456")) {
		t.Fatal("code hash not bound to user")
	}
}

func TestPasswordProblem(t *testing.T) {
	def := config.DefaultPasswordPolicy()
	strict := config.PasswordPolicy{MinLength: 12, RequireLetter: true, RequireNumber: true, RequireUpper: true, RequireSymbol: true, MaxLengthBytes: 72}
	cases := []struct {
		pol  config.PasswordPolicy
		pw   string
		want bool
	}{
		{def, "password1", true}, {def, "short1", false}, {def, "allletters", false}, {def, "12345678", false},
		{def, strings.Repeat("a1", 37), false}, // over 72 bytes
		{strict, "password1", false}, {strict, "Password-2026", true}, {strict, "Pass-1", false},
	}
	for _, c := range cases {
		if got := PasswordProblem(c.pol, c.pw) == ""; got != c.want {
			t.Errorf("%q (min %d): ok=%v want %v", c.pw, c.pol.MinLength, got, c.want)
		}
	}
	if msg := PasswordProblem(strict, "x"); !strings.Contains(msg, "12-72") || !strings.Contains(msg, "a symbol") {
		t.Errorf("message = %q", msg)
	}
}
