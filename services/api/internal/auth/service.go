// Package auth implements email/password and Google authentication, refresh-token rotation with reuse detection,
// email verification and password reset (ADR-002).
package auth

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"

	"github.com/nutriq/backend/internal/config"
	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/integrations/google"
	"github.com/nutriq/backend/internal/notifications/mailer"
)

const (
	PurposeVerifyEmail   = "verify_email"
	PurposeResetPassword = "reset_password"
	codeTTL              = 15 * time.Minute
	maxCodeAttempts      = 5
)

var (
	errInvalidCredentials  = httpx.NewError(http.StatusUnauthorized, httpx.CodeInvalidCredentials, "Email or password is incorrect.")
	errEmailTaken          = httpx.NewError(http.StatusConflict, httpx.CodeEmailTaken, "An account with this email already exists. Sign in or reset your password.")
	errInvalidCode         = httpx.NewError(http.StatusUnprocessableEntity, httpx.CodeValidation, "The code is invalid or has expired.").WithDetails(map[string]string{"code": "is invalid or has expired"})
	errInvalidResetToken   = httpx.NewError(http.StatusUnprocessableEntity, httpx.CodeValidation, "This reset link is invalid, expired or already used. Request a new one.").WithDetails(map[string]string{"token": "is invalid, expired or already used"})
	errRefreshInvalid      = httpx.NewError(http.StatusUnauthorized, httpx.CodeUnauthenticated, "Your session has ended. Please sign in again.")
	errAccountDisabled     = httpx.NewError(http.StatusForbidden, httpx.CodeAccountDisabled, "This account is not active. Contact support if you think this is a mistake.")
	errGoogleNotConfigured = httpx.NewError(http.StatusServiceUnavailable, httpx.CodeNotConfigured, "Google sign-in is not set up on this server.")
	errGoogleUnavailable   = httpx.NewError(http.StatusServiceUnavailable, httpx.CodeServiceUnavailable, "Google sign-in is temporarily unavailable. Try again shortly.")
	errGoogleInvalid       = httpx.NewError(http.StatusUnauthorized, httpx.CodeInvalidCredentials, "Google sign-in could not be verified. Please try again.")
)

type User struct {
	ID                  uuid.UUID  `json:"id"`
	Email               string     `json:"email"`
	EmailVerified       bool       `json:"email_verified"`
	EmailVerifiedAt     *time.Time `json:"email_verified_at"`
	FullName            string     `json:"full_name"`
	FirstName           string     `json:"first_name"`
	Status              string     `json:"status"`
	HasPassword         bool       `json:"has_password"`
	OnboardingCompleted bool       `json:"onboarding_completed"`
	CreatedAt           time.Time  `json:"created_at"`
}

func ToUser(u db.User) User {
	out := User{ID: u.ID, Email: u.Email, EmailVerified: u.EmailVerified, FullName: u.FullName, FirstName: u.FirstName,
		Status: u.Status, HasPassword: u.PasswordHash != nil, OnboardingCompleted: u.OnboardingCompleted, CreatedAt: u.CreatedAt.UTC()}
	if u.EmailVerifiedAt != nil {
		t := u.EmailVerifiedAt.UTC()
		out.EmailVerifiedAt = &t
	}
	return out
}

type Tokens struct {
	AccessToken      string    `json:"access_token"`
	RefreshToken     string    `json:"refresh_token"`
	AccessExpiresAt  time.Time `json:"access_expires_at"`
	RefreshExpiresAt time.Time `json:"refresh_expires_at"`
}

type AuthResponse struct {
	User    User   `json:"user"`
	Tokens  Tokens `json:"tokens"`
	NewUser bool   `json:"new_user"`
}

// Options configures the auth service.
type Options struct {
	RefreshTTL     time.Duration
	BcryptCost     int
	Password       config.PasswordPolicy
	ResetTTL       time.Duration
	ResetURL       string
	TermsVersion   string
	PrivacyVersion string
	GoogleVerifier *google.Verifier
}

type Service struct {
	Q      *db.Queries
	Tx     database.TxRunner
	Issuer TokenIssuer
	Mailer mailer.Mailer
	Options
	// dummyHash keeps login timing constant when the email does not exist.
	dummyHash []byte
}

func NewService(q *db.Queries, tx database.TxRunner, issuer TokenIssuer, m mailer.Mailer, o Options) *Service {
	if o.Password.MinLength == 0 {
		o.Password = config.DefaultPasswordPolicy()
	}
	if o.ResetTTL == 0 {
		o.ResetTTL = 30 * time.Minute
	}
	if o.ResetURL == "" {
		o.ResetURL = "nutriq://reset-password"
	}
	if o.TermsVersion == "" {
		o.TermsVersion = "2026-12-11"
	}
	if o.PrivacyVersion == "" {
		o.PrivacyVersion = o.TermsVersion
	}
	dummy, _ := bcrypt.GenerateFromPassword([]byte("nutriq-timing-equaliser-1"), o.BcryptCost)
	return &Service{Q: q, Tx: tx, Issuer: issuer, Mailer: m, Options: o, dummyHash: dummy}
}

func normaliseEmail(e string) string { return strings.ToLower(strings.TrimSpace(e)) }

// PasswordProblem returns a user-facing description of the policy when p does not satisfy it, or "".
func PasswordProblem(pol config.PasswordPolicy, p string) string {
	var letter, digit, upper, symbol bool
	for _, r := range p {
		switch {
		case unicode.IsLetter(r):
			letter = true
			if unicode.IsUpper(r) {
				upper = true
			}
		case unicode.IsDigit(r):
			digit = true
		default:
			symbol = true
		}
	}
	ok := utf8.RuneCountInString(p) >= pol.MinLength && len(p) <= pol.MaxLengthBytes &&
		(!pol.RequireLetter || letter) && (!pol.RequireNumber || digit) && (!pol.RequireUpper || upper) && (!pol.RequireSymbol || symbol)
	if ok {
		return ""
	}
	parts := []string{fmt.Sprintf("must be %d-%d characters", pol.MinLength, pol.MaxLengthBytes)}
	if pol.RequireLetter {
		parts = append(parts, "a letter")
	}
	if pol.RequireUpper {
		parts = append(parts, "an uppercase letter")
	}
	if pol.RequireNumber {
		parts = append(parts, "a number")
	}
	if pol.RequireSymbol {
		parts = append(parts, "a symbol")
	}
	if len(parts) == 1 {
		return parts[0]
	}
	return parts[0] + " and include " + strings.Join(parts[1:], ", ")
}

// PublicConfig is what the app needs to render auth screens (GET /auth/config). It contains no secrets.
type PublicConfig struct {
	PasswordPolicy    config.PasswordPolicy `json:"password_policy"`
	GoogleEnabled     bool                  `json:"google_enabled"`
	TermsVersion      string                `json:"terms_version"`
	PrivacyVersion    string                `json:"privacy_version"`
	EmailVerification bool                  `json:"email_verification"`
}

func (s *Service) PublicConfig() PublicConfig {
	return PublicConfig{PasswordPolicy: s.Password, GoogleEnabled: s.GoogleVerifier.Configured(), TermsVersion: s.TermsVersion,
		PrivacyVersion: s.PrivacyVersion, EmailVerification: true}
}

type RegisterInput struct {
	FullName        string `json:"full_name"`
	Email           string `json:"email"`
	Password        string `json:"password"`
	ConfirmPassword string `json:"confirm_password"`
	AcceptTerms     bool   `json:"accept_terms"`
}

func (s *Service) recordConsents(ctx context.Context, q *db.Queries, userID uuid.UUID, source string) error {
	if err := q.RecordConsent(ctx, db.RecordConsentParams{UserID: userID, Document: "terms", Version: s.TermsVersion, Source: source}); err != nil {
		return err
	}
	return q.RecordConsent(ctx, db.RecordConsentParams{UserID: userID, Document: "privacy", Version: s.PrivacyVersion, Source: source})
}

// Register creates an email/password account, records Terms and Privacy acceptance and emails a verification code.
func (s *Service) Register(ctx context.Context, in RegisterInput) (AuthResponse, error) {
	email := normaliseEmail(in.Email)
	fullName := httpx.CleanText(in.FullName, 100)
	v := httpx.NewValidator()
	v.Check(fullName != "", "full_name", "is required")
	v.Check(httpx.IsEmail(email), "email", "must be a valid email address")
	if msg := PasswordProblem(s.Password, in.Password); msg != "" {
		v.Add("password", msg)
	}
	v.Check(in.ConfirmPassword == in.Password, "confirm_password", "does not match the password")
	v.Check(in.AcceptTerms, "accept_terms", "you must accept the Terms of Service and Privacy Policy")
	if err := v.Err(); err != nil {
		return AuthResponse{}, err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(in.Password), s.BcryptCost)
	if err != nil {
		return AuthResponse{}, err
	}
	hs := string(hash)
	var user db.User
	var code string
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		user, err = q.CreateUser(ctx, db.CreateUserParams{Email: email, PasswordHash: &hs, FullName: fullName,
			FirstName: firstNameOf(fullName), AuthProvider: "password", EmailVerified: false})
		if err != nil {
			if database.IsUniqueViolation(err) {
				return errEmailTaken
			}
			return err
		}
		if err := q.EnsureSubscription(ctx, user.ID); err != nil {
			return err
		}
		if err := s.recordConsents(ctx, q, user.ID, "register"); err != nil {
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
	return AuthResponse{User: ToUser(user), Tokens: tokens, NewUser: true}, nil
}

func firstNameOf(full string) string {
	if f := strings.Fields(full); len(f) > 0 {
		return f[0]
	}
	return full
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
	// Status is checked only after the password, so it reveals nothing to someone without the password.
	if user.Status != "active" {
		return AuthResponse{}, errAccountDisabled
	}
	tokens, err := s.startSession(ctx, s.Q, user.ID, uuid.New())
	if err != nil {
		return AuthResponse{}, err
	}
	return AuthResponse{User: ToUser(user), Tokens: tokens}, nil
}

// Google signs in with a Google ID token verified on the server (signature, issuer, audience, expiry).
// Linking rules:
//   - a known Google subject signs in to its linked account;
//   - otherwise an existing account with the same email is linked only when Google says the email is verified.
//     If that account never verified its email, it may have been registered by someone else, so its password is
//     removed and its sessions revoked before linking (account pre-hijacking defence);
//   - otherwise a new account is created, which requires accepting the Terms and Privacy Policy.
func (s *Service) Google(ctx context.Context, idToken string, acceptTerms bool) (AuthResponse, error) {
	id, err := s.GoogleVerifier.Verify(ctx, idToken)
	switch {
	case errors.Is(err, google.ErrNotConfigured):
		return AuthResponse{}, errGoogleNotConfigured
	case errors.Is(err, google.ErrKeysUnavailable):
		slog.ErrorContext(ctx, "google signing keys unavailable", "err", err)
		return AuthResponse{}, errGoogleUnavailable
	case err != nil:
		return AuthResponse{}, errGoogleInvalid
	}
	if !id.EmailVerified || !httpx.IsEmail(id.Email) {
		return AuthResponse{}, httpx.NewError(http.StatusUnprocessableEntity, httpx.CodeValidation,
			"Your Google account email is not verified. Verify it with Google, or register with email and password.")
	}
	var user db.User
	newUser := false
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		ident, err := q.GetAuthIdentity(ctx, db.GetAuthIdentityParams{Provider: "google", ProviderSubject: id.Subject})
		if err == nil {
			user, err = q.GetUserByID(ctx, ident.UserID)
			return err
		}
		if !database.IsNotFound(err) {
			return err
		}
		user, err = q.GetUserByEmail(ctx, id.Email)
		switch {
		case err == nil:
			if !user.EmailVerified {
				if err := q.SetPasswordHash(ctx, db.SetPasswordHashParams{ID: user.ID, PasswordHash: nil}); err != nil {
					return err
				}
				if err := q.RevokeAllUserRefreshTokens(ctx, user.ID); err != nil {
					return err
				}
				if user, err = q.SetEmailVerified(ctx, user.ID); err != nil {
					return err
				}
			}
		case database.IsNotFound(err):
			if !acceptTerms {
				return httpx.Validation(map[string]string{"accept_terms": "you must accept the Terms of Service and Privacy Policy to create an account"})
			}
			name := httpx.CleanText(id.Name, 100)
			if name == "" {
				name = strings.Split(id.Email, "@")[0]
			}
			user, err = q.CreateUser(ctx, db.CreateUserParams{Email: id.Email, FullName: name, FirstName: firstNameOf(name),
				AuthProvider: "google", EmailVerified: true})
			if err != nil {
				return err
			}
			if err := q.EnsureSubscription(ctx, user.ID); err != nil {
				return err
			}
			if err := s.recordConsents(ctx, q, user.ID, "google"); err != nil {
				return err
			}
			newUser = true
		default:
			return err
		}
		email := id.Email
		_, err = q.CreateAuthIdentity(ctx, db.CreateAuthIdentityParams{UserID: user.ID, Provider: "google", ProviderSubject: id.Subject, Email: &email})
		return err
	})
	if err != nil {
		return AuthResponse{}, err
	}
	if user.Status != "active" {
		return AuthResponse{}, errAccountDisabled
	}
	tokens, err := s.startSession(ctx, s.Q, user.ID, uuid.New())
	if err != nil {
		return AuthResponse{}, err
	}
	return AuthResponse{User: ToUser(user), Tokens: tokens, NewUser: newUser}, nil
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
		u, err := q.GetUserByID(ctx, rt.UserID)
		if err != nil {
			return err
		}
		if u.Status != "active" {
			return errAccountDisabled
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

// LogoutAll revokes every session of the user (all devices).
func (s *Service) LogoutAll(ctx context.Context, userID uuid.UUID) error {
	return s.Q.RevokeAllUserRefreshTokens(ctx, userID)
}

// Me returns the current user.
func (s *Service) Me(ctx context.Context, userID uuid.UUID) (User, error) {
	u, err := s.Q.GetUserByID(ctx, userID)
	if err != nil {
		return User{}, httpx.ErrUnauthenticated
	}
	return ToUser(u), nil
}

// IsEmailVerified implements middleware.VerificationChecker. Inactive accounts are rejected here too, so a
// suspension takes effect on the next request rather than when the access token expires.
func (s *Service) IsEmailVerified(ctx context.Context, userID uuid.UUID) (bool, error) {
	u, err := s.Q.GetUserByID(ctx, userID)
	if err != nil {
		if database.IsNotFound(err) {
			return false, httpx.ErrUnauthenticated
		}
		return false, err
	}
	if u.Status != "active" {
		return false, errAccountDisabled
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

// ForgotPassword always succeeds from the caller's perspective (no user enumeration). When the account exists it
// emails a single-use reset link that expires after ResetTTL; earlier links stop working.
func (s *Service) ForgotPassword(ctx context.Context, email string) error {
	user, err := s.Q.GetUserByEmail(ctx, normaliseEmail(email))
	if err != nil {
		if database.IsNotFound(err) {
			return nil
		}
		return err
	}
	if user.Status != "active" {
		return nil
	}
	raw, hash, err := NewOpaqueToken()
	if err != nil {
		return err
	}
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		if err := q.InvalidatePasswordResetTokens(ctx, user.ID); err != nil {
			return err
		}
		return q.CreatePasswordResetToken(ctx, db.CreatePasswordResetTokenParams{UserID: user.ID, TokenHash: hash, ExpiresAt: time.Now().Add(s.ResetTTL)})
	})
	if err != nil {
		return err
	}
	link := s.ResetURL + "?token=" + url.QueryEscape(raw)
	mins := int(s.ResetTTL.Minutes())
	msg := mailer.Message{To: user.Email, Subject: "Reset your NutriQ password",
		Body: fmt.Sprintf("Hi %s,\n\nOpen this link on your phone to choose a new password:\n%s\n\nOr paste this reset code into the app:\n%s\n\nIt expires in %d minutes and works once. If you did not ask for this, you can ignore this email; your password has not changed.\n",
			user.FirstName, link, raw, mins)}
	if err := s.Mailer.Send(ctx, msg); err != nil {
		slog.ErrorContext(ctx, "send password reset email failed", "err", err)
	}
	return nil
}

// ResetPassword consumes a reset token, sets the new password and signs out every session.
func (s *Service) ResetPassword(ctx context.Context, token, newPassword, confirm string) error {
	token = strings.TrimSpace(token)
	v := httpx.NewValidator()
	v.Check(token != "" && len(token) <= 128, "token", "is required")
	if msg := PasswordProblem(s.Password, newPassword); msg != "" {
		v.Add("new_password", msg)
	}
	v.Check(confirm == newPassword, "confirm_password", "does not match the password")
	if err := v.Err(); err != nil {
		return err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(newPassword), s.BcryptCost)
	if err != nil {
		return err
	}
	return s.Tx.InTx(ctx, func(q *db.Queries) error {
		t, err := q.GetPasswordResetTokenForUpdate(ctx, HashToken(token))
		if err != nil {
			if database.IsNotFound(err) {
				return errInvalidResetToken
			}
			return err
		}
		if t.UsedAt != nil || time.Now().After(t.ExpiresAt) {
			return errInvalidResetToken
		}
		if err := q.UsePasswordResetToken(ctx, t.ID); err != nil {
			return err
		}
		if err := q.InvalidatePasswordResetTokens(ctx, t.UserID); err != nil {
			return err
		}
		hs := string(hash)
		if err := q.SetPasswordHash(ctx, db.SetPasswordHashParams{ID: t.UserID, PasswordHash: &hs}); err != nil {
			return err
		}
		// Completing a reset also proves ownership of the email address.
		if _, err := q.SetEmailVerified(ctx, t.UserID); err != nil {
			return err
		}
		return q.RevokeAllUserRefreshTokens(ctx, t.UserID)
	})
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
