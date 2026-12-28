package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"os"
	"strings"

	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/crypto/bcrypt"

	"github.com/nutriq/backend/internal/auth"
	"github.com/nutriq/backend/internal/config"
	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
	"github.com/nutriq/backend/internal/httpx"
)

// superAdmin creates a verified account with the admin role, or gives it to an existing account. It is for the first
// admin, and for getting back in when nobody else can: it works without email, because whoever runs it already holds
// the database's address. Everyone else is invited from the dashboard.
func superAdmin(ctx context.Context, args []string) error {
	fs := flag.NewFlagSet("super-admin", flag.ExitOnError)
	email := fs.String("email", "", "account email")
	name := fs.String("name", "", "full name, for a new account")
	_ = fs.Parse(args)
	address := strings.ToLower(strings.TrimSpace(*email))
	if !httpx.IsEmail(address) {
		return errors.New("-email must be a valid email address")
	}
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return errors.New("DATABASE_URL is required")
	}
	var hash *string
	if p := os.Getenv("ADMIN_PASSWORD"); p != "" {
		if msg := auth.PasswordProblem(config.DefaultPasswordPolicy(), p); msg != "" {
			return errors.New("the password " + msg)
		}
		b, err := bcrypt.GenerateFromPassword([]byte(p), 12)
		if err != nil {
			return err
		}
		h := string(b)
		hash = &h
	}
	pool, err := database.Connect(ctx, url)
	if err != nil {
		return err
	}
	defer pool.Close()
	created := false
	err = database.PoolTx{Pool: pool}.InTx(ctx, func(q *db.Queries) error {
		u, err := q.GetUserByEmail(ctx, address)
		switch {
		case database.IsNotFound(err):
			if hash == nil {
				return errors.New("there is no account with that email, so a password is needed to create it")
			}
			full := httpx.CleanText(*name, 100)
			if full == "" {
				return errors.New("there is no account with that email, so a name is needed to create it")
			}
			created = true
			if u, err = q.CreateUser(ctx, db.CreateUserParams{Email: address, PasswordHash: hash, FullName: full,
				FirstName: strings.Fields(full)[0], AuthProvider: "password", EmailVerified: true}); err != nil {
				return err
			}
			if err = q.EnsureSubscription(ctx, u.ID); err != nil {
				return err
			}
		case err != nil:
			return err
		case hash != nil:
			if err := q.SetPasswordHash(ctx, db.SetPasswordHashParams{ID: u.ID, PasswordHash: hash}); err != nil {
				return err
			}
			if err := q.RevokeAllUserRefreshTokens(ctx, u.ID); err != nil {
				return err
			}
		case u.PasswordHash == nil || u.TempPasswordExpiresAt != nil || !u.EmailVerified:
			// An unverified password may belong to someone who does not own the address.
			return errors.New("this account has no password of its own yet, or its email is not verified: choose a password")
		}
		if _, err := q.SetEmailVerified(ctx, u.ID); err != nil {
			return err
		}
		if _, err := q.AdminUpdateUserAccess(ctx, db.AdminUpdateUserAccessParams{ID: u.ID, Role: "admin", Status: "active"}); err != nil {
			return err
		}
		changes, err := json.Marshal(map[string]any{"role": "admin", "created": created, "password_set": hash != nil})
		if err != nil {
			return err
		}
		return q.InsertAdminAudit(ctx, db.InsertAdminAuditParams{Entity: "user", EntityKey: u.ID.String(), Action: "made_super_admin", Changes: changes})
	})
	var pg *pgconn.PgError
	if errors.As(err, &pg) && (pg.Code == "42703" || pg.Code == "42P01") {
		return errors.New("this database is older than this code: deploy the API first, open its address once, then try again")
	}
	if err != nil {
		return err
	}
	what := "now has every admin right"
	if created {
		what = "was created with every admin right"
	}
	fmt.Printf("%s %s. Sign in on the dashboard with this email and password.\n", address, what)
	return nil
}
