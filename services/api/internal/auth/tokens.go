package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/middleware"
)

var (
	errTokenExpired = httpx.NewError(http.StatusUnauthorized, httpx.CodeTokenExpired, "Your session has expired.")
	errTokenInvalid = httpx.NewError(http.StatusUnauthorized, httpx.CodeUnauthenticated, "Authentication required.")
)

// TokenIssuer signs and verifies HS256 access tokens (ADR-002).
type TokenIssuer struct {
	Secret []byte
	TTL    time.Duration
	Now    func() time.Time
}

type accessClaims struct {
	SID string `json:"sid"`
	Typ string `json:"typ"`
	jwt.RegisteredClaims
}

func (t TokenIssuer) now() time.Time {
	if t.Now != nil {
		return t.Now()
	}
	return time.Now()
}

func (t TokenIssuer) IssueAccess(userID, sessionID uuid.UUID) (string, time.Time, error) {
	now := t.now()
	exp := now.Add(t.TTL)
	claims := accessClaims{
		SID: sessionID.String(),
		Typ: "access",
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   userID.String(),
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(exp),
			Issuer:    "nutriq",
		},
	}
	s, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(t.Secret)
	return s, exp, err
}

func (t TokenIssuer) VerifyAccess(token string) (middleware.Principal, error) {
	var c accessClaims
	_, err := jwt.ParseWithClaims(token, &c, func(*jwt.Token) (any, error) { return t.Secret, nil },
		jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
		jwt.WithTimeFunc(t.now),
		jwt.WithIssuer("nutriq"),
	)
	if err != nil {
		if errors.Is(err, jwt.ErrTokenExpired) {
			return middleware.Principal{}, errTokenExpired
		}
		return middleware.Principal{}, errTokenInvalid
	}
	if c.Typ != "access" {
		return middleware.Principal{}, errTokenInvalid
	}
	uid, err1 := uuid.Parse(c.Subject)
	sid, err2 := uuid.Parse(c.SID)
	if err1 != nil || err2 != nil {
		return middleware.Principal{}, errTokenInvalid
	}
	return middleware.Principal{UserID: uid, SessionID: sid}, nil
}

// NewOpaqueToken returns a 256-bit random URL-safe token and its SHA-256 hash (only the hash is stored).
func NewOpaqueToken() (string, []byte, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", nil, err
	}
	tok := base64.RawURLEncoding.EncodeToString(b)
	return tok, HashToken(tok), nil
}

func HashToken(tok string) []byte {
	h := sha256.Sum256([]byte(tok))
	return h[:]
}

// NewCode returns a uniformly random 6-digit numeric code.
func NewCode() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%06d", n.Int64()), nil
}

// HashCode binds the code to the user so identical codes for different users hash differently.
func HashCode(userID uuid.UUID, purpose, code string) []byte {
	h := sha256.Sum256([]byte(userID.String() + ":" + purpose + ":" + code))
	return h[:]
}
