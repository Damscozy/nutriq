// Package auth implements email/password authentication, refresh-token rotation, email verification and
// password reset (ADR-002).
package auth

import (
	"context"
	"crypto/subtle"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/notifications/mailer"
)

const (
	PurposeVerifyEmail   = "verify_email"
	PurposeResetPassword = "reset_password"
	codeTTL              = 15 * time.Minute
	maxCodeAttempts      = 5
)

var (
	errInvalidCredentials = httpx.NewError(http.StatusUnauthorized, httpx.CodeInvalidCredentials, "Email or password is incorrect.")
	errEmailTaken         = httpx.NewError(http.StatusConflict, httpx.CodeEmailTaken, "An account with this email already exists.")
	errInvalidCode        = httpx.NewError(http.StatusUnprocessableEntity, httpx.CodeValidation, "The code is invalid or has expired.").WithDetails(map[string]string{"code": "is invalid or has expired"})
	errRefreshInvalid     = httpx.NewError(http.StatusUnauthorized, httpx.CodeUnauthenticated, "Your session has ended. Please sign in again.")
)

type User struct {
	ID                  uuid.UUID `json:"id"`
	Email               string    `json:"email"`
	EmailVerified       bool      `json:"email_verified"`
	FirstName           string    `json:"first_name"`
	OnboardingCompleted bool      `json:"onboarding_completed"`
	CreatedAt           time.Time `json:"created_at"`
}

func ToUser(u db.User) User {
	return User{ID: u.ID, Email: u.Email, EmailVerified: u.EmailVerified, FirstName: u.FirstName,
		OnboardingCompleted: u.OnboardingCompleted, CreatedAt: u.CreatedAt.UTC()}
}

type Tokens struct {
	AccessToken      string    `json:"access_token"`
	RefreshToken     string    `json:"refresh_token"`
	AccessExpiresAt  time.Time `json:"access_expires_at"`
	RefreshExpiresAt time.Time `json:"refresh_expires_at"`
}

type AuthResponse struct {
	User   User   `json:"user"`
	Tokens Tokens `json:"tokens"`
}

type Service struct {
	Q          *db.Queries
	Tx         database.TxRunner
	Issuer     TokenIssuer
	Mailer     mailer.Mailer
	RefreshTTL time.Duration
	BcryptCost int
	// dummyHash keeps login timing constant when the email does not exist.
	dummyHash []byte
}

func NewService(q *db.Queries, tx database.TxRunner, issuer TokenIssuer, m mailer.Mailer, refreshTTL time.Duration, cost int) *Service {
	dummy, _ := bcrypt.GenerateFromPassword([]byte("nutriq-timing-equaliser-1"), cost)
	return &Service{Q: q, Tx: tx, Issuer: issuer, Mailer: m, RefreshTTL: refreshTTL, BcryptCost: cost, dummyHash: dummy}
}

func normaliseEmail(e string) string { return strings.ToLower(strings.TrimSpace(e)) }

func (s *Service) Signup(ctx context.Context, email, password, firstName string) (AuthResponse, error) {
	email = normaliseEmail(email)
	firstName = httpx.CleanText(firstName, 60)
	v := httpx.NewValidator()
	v.Check(httpx.IsEmail(email), "email", "must be a valid email address")
	v.Check(httpx.StrongPassword(password), "password", "must be 8-72 characters with at least one letter and one digit")
	v.Check(firstName != "", "first_name", "is required")
	if err := v.Err(); err != nil {
		return AuthResponse{}, err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), s.BcryptCost)
	if err != nil {
		return AuthResponse{}, err
	}
	hs := string(hash)
	var user db.User
	var code string
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		user, err = q.CreateUser(ctx, db.CreateUserParams{Email: email, PasswordHash: &hs, FirstName: firstName})
		if err != nil {
			if database.IsUniqueViolation(err) {
				return errEmailTaken
			}
			return err
		}
		if err := q.EnsureSubscription(ctx, user.ID); err != nil {
			return err
		}
		code, err = s.createCode(ctx, q, user.ID, PurposeVerifyEmail)
		return err
	})
	if err != nil {
		return AuthResponse{}, err
	}
	s.sendCode(ctx, user, PurposeVerifyEmail, code)
	tokens, err := s.startSession(ctx, s.Q, user.ID, uuid.New())
	if err != nil {
		return AuthResponse{}, err
	}
	return AuthResponse{User: ToUser(user), Tokens: tokens}, nil
}

func (s *Service) Login(ctx context.Context, email, password string) (AuthResponse, error) {
	email = normaliseEmail(email)
	user, err := s.Q.GetUserByEmail(ctx, email)
	if err != nil {
		if database.IsNotFound(err) {
			_ = bcrypt.CompareHashAndPassword(s.dummyHash, []byte(password))
			return AuthResponse{}, errInvalidCredentials
		}
		return AuthResponse{}, err
	}
	if user.PasswordHash == nil {
		_ = bcrypt.CompareHashAndPassword(s.dummyHash, []byte(password))
		return AuthResponse{}, errInvalidCredentials
	}
	if bcrypt.CompareHashAndPassword([]byte(*user.PasswordHash), []byte(password)) != nil {
		return AuthResponse{}, errInvalidCredentials
	}
	tokens, err := s.startSession(ctx, s.Q, user.ID, uuid.New())
	if err != nil {
		return AuthResponse{}, err
	}
	return AuthResponse{User: ToUser(user), Tokens: tokens}, nil
}

func (s *Service) startSession(ctx context.Context, q *db.Queries, userID, family uuid.UUID) (Tokens, error) {
	raw, hash, err := NewOpaqueToken()
	if err != nil {
		return Tokens{}, err
	}
	refreshExp := time.Now().Add(s.RefreshTTL).UTC()
	if _, err := q.CreateRefreshToken(ctx, db.CreateRefreshTokenParams{UserID: userID, FamilyID: family, TokenHash: hash, ExpiresAt: refreshExp}); err != nil {
		return Tokens{}, err
	}
	access, accessExp, err := s.Issuer.IssueAccess(userID, family)
	if err != nil {
		return Tokens{}, err
	}
	return Tokens{AccessToken: access, RefreshToken: raw, AccessExpiresAt: accessExp.UTC(), RefreshExpiresAt: refreshExp}, nil
}

// Refresh rotates a refresh token. Re-use of an already-rotated token revokes the whole family (theft detection).
func (s *Service) Refresh(ctx context.Context, refreshToken string) (Tokens, error) {
	if refreshToken == "" {
		return Tokens{}, errRefreshInvalid
	}
	var out Tokens
	reused := false
	var reusedFamily uuid.UUID
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		rt, err := q.GetRefreshTokenByHashForUpdate(ctx, HashToken(refreshToken))
		if err != nil {
			if database.IsNotFound(err) {
				return errRefreshInvalid
			}
			return err
		}
		if rt.RevokedAt != nil || time.Now().After(rt.ExpiresAt) {
			return errRefreshInvalid
		}
		if rt.RotatedAt != nil {
			reused = true
			reusedFamily = rt.FamilyID
			return errRefreshInvalid
		}
		if err := q.MarkRefreshTokenRotated(ctx, rt.ID); err != nil {
			return err
		}
		out, err = s.startSession(ctx, q, rt.UserID, rt.FamilyID)
		return err
	})
	if reused {
		// Outside the failed transaction so the revocation is committed.
		if rerr := s.Q.RevokeRefreshFamily(ctx, reusedFamily); rerr != nil {
			slog.ErrorContext(ctx, "revoke reused refresh family", "err", rerr)
		}
		slog.WarnContext(ctx, "refresh token reuse detected; session revoked", "family_id", reusedFamily)
	}
	return out, err
}

// Logout revokes the session (family) the refresh token belongs to, if it belongs to the caller.
func (s *Service) Logout(ctx context.Context, userID uuid.UUID, refreshToken string) error {
	rt, err := s.Q.GetRefreshTokenByHashForUpdate(ctx, HashToken(refreshToken))
	if err != nil {
		if database.IsNotFound(err) {
			return nil // idempotent
		}
		return err
	}
	if rt.UserID != userID {
		return nil
	}
	return s.Q.RevokeRefreshFamily(ctx, rt.FamilyID)
}

// IsEmailVerified implements middleware.VerificationChecker.
func (s *Service) IsEmailVerified(ctx context.Context, userID uuid.UUID) (bool, error) {
	u, err := s.Q.GetUserByID(ctx, userID)
	if err != nil {
		if database.IsNotFound(err) {
			return false, httpx.ErrUnauthenticated
		}
		return false, err
	}
	return u.EmailVerified, nil
}

func (s *Service) createCode(ctx context.Context, q *db.Queries, userID uuid.UUID, purpose string) (string, error) {
	if err := q.InvalidateAuthCodes(ctx, db.InvalidateAuthCodesParams{UserID: userID, Purpose: purpose}); err != nil {
		return "", err
	}
	code, err := NewCode()
	if err != nil {
		return "", err
	}
	_, err = q.CreateAuthCode(ctx, db.CreateAuthCodeParams{
		UserID: userID, Purpose: purpose, CodeHash: HashCode(userID, purpose, code), ExpiresAt: time.Now().Add(codeTTL),
	})
	return code, err
}

func (s *Service) sendCode(ctx context.Context, u db.User, purpose, code string) {
	msg := mailer.Message{To: u.Email}
	switch purpose {
	case PurposeVerifyEmail:
		msg.Subject = "Verify your NutriQ email"
		msg.Body = "Hi " + u.FirstName + ",\n\nYour NutriQ verification code is " + code + ". It expires in 15 minutes.\n"
	case PurposeResetPassword:
		msg.Subject = "Reset your NutriQ password"
		msg.Body = "Hi " + u.FirstName + ",\n\nYour NutriQ password reset code is " + code + ". It expires in 15 minutes.\nIf you did not request this, you can ignore this email.\n"
	}
	if err := s.Mailer.Send(ctx, msg); err != nil {
		slog.ErrorContext(ctx, "send auth email failed", "purpose", purpose, "err", err)
	}
}

// checkCode validates and consumes a code inside the given transaction.
func checkCode(ctx context.Context, q *db.Queries, userID uuid.UUID, purpose, code string) (bool, error) {
	ac, err := q.GetLatestAuthCodeForUpdate(ctx, db.GetLatestAuthCodeForUpdateParams{UserID: userID, Purpose: purpose})
	if err != nil {
		if database.IsNotFound(err) {
			return false, nil
		}
		return false, err
	}
	if time.Now().After(ac.ExpiresAt) || ac.Attempts >= maxCodeAttempts {
		return false, nil
	}
	if subtle.ConstantTimeCompare(ac.CodeHash, HashCode(userID, purpose, strings.TrimSpace(code))) != 1 {
		if err := q.IncrementAuthCodeAttempts(ctx, ac.ID); err != nil {
			return false, err
		}
		return false, nil
	}
	return true, q.ConsumeAuthCode(ctx, ac.ID)
}

func (s *Service) VerifyEmail(ctx context.Context, userID uuid.UUID, code string) (User, error) {
	var user db.User
	ok := false
	err := s.Tx.InTx(ctx, func(q *db.Queries) error {
		var err error
		ok, err = checkCode(ctx, q, userID, PurposeVerifyEmail, code)
		if err != nil || !ok {
			return err
		}
		user, err = q.SetEmailVerified(ctx, userID)
		return err
	})
	if err != nil {
		return User{}, err
	}
	if !ok {
		return User{}, errInvalidCode
	}
	return ToUser(user), nil
}

func (s *Service) ResendVerification(ctx context.Context, userID uuid.UUID) error {
	user, err := s.Q.GetUserByID(ctx, userID)
	if err != nil {
		return err
	}
	if user.EmailVerified {
		return nil
	}
	code, err := s.createCode(ctx, s.Q, userID, PurposeVerifyEmail)
	if err != nil {
		return err
	}
	s.sendCode(ctx, user, PurposeVerifyEmail, code)
	return nil
}

// ForgotPassword always succeeds from the caller's perspective (no user enumeration).
func (s *Service) ForgotPassword(ctx context.Context, email string) error {
	user, err := s.Q.GetUserByEmail(ctx, normaliseEmail(email))
	if err != nil {
		if database.IsNotFound(err) {
			return nil
		}
		return err
	}
	code, err := s.createCode(ctx, s.Q, user.ID, PurposeResetPassword)
	if err != nil {
		return err
	}
	s.sendCode(ctx, user, PurposeResetPassword, code)
	return nil
}

func (s *Service) ResetPassword(ctx context.Context, email, code, newPassword string) error {
	v := httpx.NewValidator()
	v.Check(httpx.StrongPassword(newPassword), "new_password", "must be 8-72 characters with at least one letter and one digit")
	v.Check(len(strings.TrimSpace(code)) == 6, "code", "must be the 6-digit code from your email")
	if err := v.Err(); err != nil {
		return err
	}
	user, err := s.Q.GetUserByEmail(ctx, normaliseEmail(email))
	if err != nil {
		if database.IsNotFound(err) {
			return errInvalidCode
		}
		return err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(newPassword), s.BcryptCost)
	if err != nil {
		return err
	}
	ok := false
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		var err error
		ok, err = checkCode(ctx, q, user.ID, PurposeResetPassword, code)
		if err != nil || !ok {
			return err
		}
		hs := string(hash)
		if err := q.SetPasswordHash(ctx, db.SetPasswordHashParams{ID: user.ID, PasswordHash: &hs}); err != nil {
			return err
		}
		// Completing a reset also proves ownership of the email address.
		if !user.EmailVerified {
			if _, err := q.SetEmailVerified(ctx, user.ID); err != nil {
				return err
			}
		}
		return q.RevokeAllUserRefreshTokens(ctx, user.ID)
	})
	if err != nil {
		return err
	}
	if !ok {
		return errInvalidCode
	}
	return nil
}

// VerifyPassword checks the caller's password (used by account deletion).
func (s *Service) VerifyPassword(ctx context.Context, userID uuid.UUID, password string) error {
	u, err := s.Q.GetUserByID(ctx, userID)
	if err != nil {
		return err
	}
	if u.PasswordHash == nil || bcrypt.CompareHashAndPassword([]byte(*u.PasswordHash), []byte(password)) != nil {
		return errInvalidCredentials
	}
	return nil
}
