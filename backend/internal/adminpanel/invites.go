package adminpanel

import (
	"context"
	"log/slog"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
	"github.com/nutriq/backend/internal/notifications/email"
)

type InviteInput struct {
	Email    string `json:"email"`
	FullName string `json:"full_name"`
	Role     string `json:"role"`
}

type Invite struct {
	UserID uuid.UUID `json:"user_id"`
	// ExpiresAt is when the temporary password stops working. Null for someone who already has an account: they keep
	// their own password.
	ExpiresAt *time.Time `json:"expires_at"`
	// EmailSent is false when the email service refused the message. The invite exists and can be sent again.
	EmailSent bool `json:"email_sent"`
}

// staff runs a change to who can open the dashboard. The lock stops an admin who was demoted a moment ago.
func (s *Service) staff(ctx context.Context, actor uuid.UUID, fn func(q *db.Queries) error) error {
	return s.Tx.InTx(ctx, func(q *db.Queries) error {
		admins, err := q.AdminLockAdmins(ctx)
		if err != nil {
			return err
		}
		if !slices.Contains(admins, actor) {
			return httpx.ErrForbidden
		}
		return fn(q)
	})
}

func (s *Service) mail(ctx context.Context, to string, e email.Email) bool {
	if err := s.Auth.Mailer.Send(ctx, e.To(to)); err != nil {
		slog.ErrorContext(ctx, "send invite failed", "err", err)
		return false
	}
	return true
}

// Invite gives someone a staff role and emails them how to sign in. A new person gets a temporary password that they
// must replace at the first sign-in. Someone with a verified account keeps their own password.
func (s *Service) Invite(ctx context.Context, actor uuid.UUID, in InviteInput) (Invite, error) {
	address := strings.ToLower(strings.TrimSpace(in.Email))
	name := httpx.CleanText(in.FullName, 100)
	v := httpx.NewValidator()
	v.Check(httpx.IsEmail(address), "email", "must be a valid email address")
	v.Check(name != "", "full_name", "is required")
	v.Check(slices.Contains(StaffRoles, in.Role), "role", "must be admin, nutrition_data_manager or analyst")
	if err := v.Err(); err != nil {
		return Invite{}, err
	}
	var out Invite
	var msg email.Email
	err := s.staff(ctx, actor, func(q *db.Queries) error {
		inviter, err := q.GetUserByID(ctx, actor)
		if err != nil {
			return err
		}
		u, err := q.GetUserByEmail(ctx, address)
		switch {
		case database.IsNotFound(err):
			u, err = q.CreateUser(ctx, db.CreateUserParams{Email: address, FullName: name, FirstName: strings.Fields(name)[0], AuthProvider: "password"})
			if database.IsUniqueViolation(err) {
				return conflict("This person just signed up. Try again.")
			}
			if err == nil {
				err = q.EnsureSubscription(ctx, u.ID)
			}
			if err != nil {
				return err
			}
		case err != nil:
			return err
		case u.Role != "user" && u.TempPasswordExpiresAt != nil:
			return conflict("This person is already invited. Open their page to send the invite again.")
		case u.Role != "user":
			return conflict("This person already has a staff role. Change it on their page.")
		case u.Status == "suspended":
			return conflict("This account is suspended. Lift the suspension first.")
		}
		out = Invite{UserID: u.ID}
		if _, err := q.AdminUpdateUserAccess(ctx, db.AdminUpdateUserAccessParams{ID: u.ID, Role: in.Role, Status: u.Status}); err != nil {
			return err
		}
		if u.EmailVerified {
			msg = email.StaffAccess(u.FirstName, inviter.FullName, roleNames[in.Role], s.AdminURL)
		} else {
			// Anyone could have signed up with this address without owning it, so an unverified password never counts.
			password, expires, err := s.Auth.SetTemporaryPassword(ctx, q, u.ID)
			if err != nil {
				return err
			}
			out.ExpiresAt = &expires
			msg = email.StaffInvite(u.FirstName, inviter.FullName, roleNames[in.Role], u.Email, password, s.AdminURL, expires)
		}
		return audit(ctx, q, "user", u.ID.String(), "invited", &actor, map[string]any{"role": in.Role})
	})
	if err != nil {
		return Invite{}, err
	}
	out.EmailSent = s.mail(ctx, address, msg)
	return out, nil
}

// ResendInvite emails a new temporary password. The earlier one stops working.
func (s *Service) ResendInvite(ctx context.Context, actor, id uuid.UUID) (Invite, error) {
	out := Invite{UserID: id}
	var to string
	var msg email.Email
	err := s.staff(ctx, actor, func(q *db.Queries) error {
		u, err := invited(ctx, q, id)
		if err != nil {
			return err
		}
		inviter, err := q.GetUserByID(ctx, actor)
		if err != nil {
			return err
		}
		password, expires, err := s.Auth.SetTemporaryPassword(ctx, q, id)
		if err != nil {
			return err
		}
		to, out.ExpiresAt = u.Email, &expires
		msg = email.StaffInvite(u.FirstName, inviter.FullName, roleNames[u.Role], u.Email, password, s.AdminURL, expires)
		return audit(ctx, q, "user", id.String(), "invite_sent_again", &actor, map[string]any{})
	})
	if err != nil {
		return Invite{}, err
	}
	out.EmailSent = s.mail(ctx, to, msg)
	return out, nil
}

// CancelInvite takes back the role and the temporary password. The account stays, as a customer nobody can sign in to
// until the owner of the address resets the password.
func (s *Service) CancelInvite(ctx context.Context, actor, id uuid.UUID) error {
	return s.staff(ctx, actor, func(q *db.Queries) error {
		u, err := invited(ctx, q, id)
		if err != nil {
			return err
		}
		if _, err := q.AdminUpdateUserAccess(ctx, db.AdminUpdateUserAccessParams{ID: id, Role: "user", Status: u.Status}); err != nil {
			return err
		}
		if err := s.Auth.RemovePassword(ctx, q, id); err != nil {
			return err
		}
		return audit(ctx, q, "user", id.String(), "invite_cancelled", &actor, map[string]any{"role": change{From: u.Role, To: "user"}})
	})
}

func invited(ctx context.Context, q *db.Queries, id uuid.UUID) (db.User, error) {
	u, err := found(q.GetUserByID(ctx, id))
	if err != nil {
		return u, err
	}
	if u.TempPasswordExpiresAt == nil || u.Role == "user" {
		return u, conflict("This person has no open invite.")
	}
	return u, nil
}

var roleNames = map[string]string{"admin": "Admin", "nutrition_data_manager": "Nutrition data manager", "analyst": "Analyst"}
