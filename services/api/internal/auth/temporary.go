package auth

import (
	"context"
	"crypto/rand"
	"log/slog"
	"math/big"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/notifications/email"
)

const (
	purposeFirstPassword = "first_password"
	// TemporaryPasswordTTL is how long an invited person has to sign in for the first time.
	TemporaryPasswordTTL = 72 * time.Hour
)

var (
	errPasswordChange = httpx.NewError(http.StatusForbidden, httpx.CodePasswordChange, "This password is temporary. Choose your own with the 6-digit code we just emailed you.")
	errTempExpired    = httpx.NewError(http.StatusForbidden, httpx.CodeTempPasswordExpired, "This temporary password has expired. Ask for a new invite, or use Forgot password.")
	errCodeNotSent    = httpx.NewError(http.StatusServiceUnavailable, httpx.CodeServiceUnavailable, "We could not email your code. Try again shortly.")
)

// temporaryPassword is random, meets the password policy and leaves out letters and digits that look alike.
func (s *Service) temporaryPassword() (string, error) {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"
	for {
		var b strings.Builder
		for i := 0; b.Len() < max(14, s.Password.MinLength); i++ {
			if i > 0 && i%4 == 0 {
				b.WriteByte('-')
			}
			n, err := rand.Int(rand.Reader, big.NewInt(int64(len(alphabet))))
			if err != nil {
				return "", err
			}
			b.WriteByte(alphabet[n.Int64()])
		}
		if PasswordProblem(s.Password, b.String()) == "" {
			return b.String(), nil
		}
	}
}

// SetTemporaryPassword replaces the password with a temporary one and returns it, to be emailed and never stored. It
// ends every session, code and reset link of the account.
func (s *Service) SetTemporaryPassword(ctx context.Context, q *db.Queries, userID uuid.UUID) (string, time.Time, error) {
	expires := time.Now().Add(TemporaryPasswordTTL).UTC()
	plain, err := s.temporaryPassword()
	if err != nil {
		return "", expires, err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(plain), s.BcryptCost)
	if err != nil {
		return "", expires, err
	}
	hs := string(hash)
	if err := q.SetTemporaryPassword(ctx, db.SetTemporaryPasswordParams{ID: userID, PasswordHash: &hs, TempPasswordExpiresAt: &expires}); err != nil {
		return "", expires, err
	}
	return plain, expires, s.endAccess(ctx, q, userID)
}

// RemovePassword makes the account impossible to sign in to with a password until its owner resets it.
func (s *Service) RemovePassword(ctx context.Context, q *db.Queries, userID uuid.UUID) error {
	if err := q.SetPasswordHash(ctx, db.SetPasswordHashParams{ID: userID, PasswordHash: nil}); err != nil {
		return err
	}
	return s.endAccess(ctx, q, userID)
}

func (s *Service) endAccess(ctx context.Context, q *db.Queries, userID uuid.UUID) error {
	if err := q.InvalidateAuthCodes(ctx, db.InvalidateAuthCodesParams{UserID: userID, Purpose: purposeFirstPassword}); err != nil {
		return err
	}
	if err := q.InvalidatePasswordResetTokens(ctx, userID); err != nil {
		return err
	}
	return q.RevokeAllUserRefreshTokens(ctx, userID)
}

// askForFirstPassword answers a correct temporary password: a code goes to the account's email, and no session starts.
func (s *Service) askForFirstPassword(ctx context.Context, user db.User) error {
	if err := checkTemporary(user); err != nil {
		return err
	}
	code, err := s.createCode(ctx, s.Q, user.ID, purposeFirstPassword)
	if err != nil {
		return err
	}
	if err := s.Mailer.Send(ctx, email.FirstPassword(user.FirstName, code, codeTTL).To(user.Email)); err != nil {
		slog.ErrorContext(ctx, "send first password code failed", "err", err)
		return errCodeNotSent
	}
	return errPasswordChange
}

func checkTemporary(user db.User) error {
	switch {
	case user.Status != "active":
		return errAccountDisabled
	case time.Now().After(*user.TempPasswordExpiresAt):
		return errTempExpired
	}
	return nil
}

type FirstPasswordInput struct {
	Email             string `json:"email"`
	TemporaryPassword string `json:"temporary_password"`
	Code              string `json:"code"`
	NewPassword       string `json:"new_password"`
	ConfirmPassword   string `json:"confirm_password"`
}

// FirstPassword replaces a temporary password with the person's own and signs them in. It needs the temporary password
// and the code emailed when they tried to sign in with it, so it also verifies the email address.
func (s *Service) FirstPassword(ctx context.Context, in FirstPasswordInput) (AuthResponse, error) {
	user, err := s.byPassword(ctx, in.Email, in.TemporaryPassword)
	if err != nil {
		return AuthResponse{}, err
	}
	if user.TempPasswordExpiresAt == nil {
		return AuthResponse{}, httpx.NewError(http.StatusConflict, httpx.CodeConflict, "You already chose your password. Sign in with it.")
	}
	if err := checkTemporary(user); err != nil {
		return AuthResponse{}, err
	}
	v := httpx.NewValidator()
	if msg := PasswordProblem(s.Password, in.NewPassword); msg != "" {
		v.Add("new_password", msg)
	} else {
		v.Check(in.NewPassword != in.TemporaryPassword, "new_password", "must differ from the temporary password")
	}
	v.Check(in.ConfirmPassword == in.NewPassword, "confirm_password", "does not match the password")
	if err := v.Err(); err != nil { // before the code is used up
		return AuthResponse{}, err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(in.NewPassword), s.BcryptCost)
	if err != nil {
		return AuthResponse{}, err
	}
	hs := string(hash)
	var tokens Tokens
	ok := false
	err = s.Tx.InTx(ctx, func(q *db.Queries) error {
		var err error
		// A wrong code is counted, so it must not roll the transaction back.
		if ok, err = checkCode(ctx, q, user.ID, purposeFirstPassword, in.Code); err != nil || !ok {
			return err
		}
		if err := q.SetPasswordHash(ctx, db.SetPasswordHashParams{ID: user.ID, PasswordHash: &hs}); err != nil {
			return err
		}
		if user, err = q.SetEmailVerified(ctx, user.ID); err != nil {
			return err
		}
		if err := s.endAccess(ctx, q, user.ID); err != nil {
			return err
		}
		tokens, err = s.startSession(ctx, q, user.ID, uuid.New())
		return err
	})
	if err != nil {
		return AuthResponse{}, err
	}
	if !ok {
		return AuthResponse{}, errInvalidCode
	}
	s.SendEmail(ctx, user.Email, email.PasswordChanged(user.FirstName))
	return AuthResponse{User: ToUser(user), Tokens: tokens}, nil
}

// byPassword finds the account an email and password belong to. Every failure looks the same and takes as long.
func (s *Service) byPassword(ctx context.Context, address, password string) (db.User, error) {
	user, err := s.Q.GetUserByEmail(ctx, normaliseEmail(address))
	if err != nil && !database.IsNotFound(err) {
		return db.User{}, err
	}
	if err != nil || user.PasswordHash == nil {
		_ = bcrypt.CompareHashAndPassword(s.dummyHash, []byte(password))
		return db.User{}, errInvalidCredentials
	}
	if bcrypt.CompareHashAndPassword([]byte(*user.PasswordHash), []byte(password)) != nil {
		return db.User{}, errInvalidCredentials
	}
	return user, nil
}
