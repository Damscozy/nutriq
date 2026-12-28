// Command admin performs operator tasks that must not be exposed over HTTP.
//
//	go run ./cmd/admin grant-role -email someone@example.com -role nutrition_data_manager
//	go run ./cmd/admin grant-role -email someone@example.com -role user   # revoke
//	go run ./cmd/admin super-admin -email you@example.com -name 'Your Name'     # or `make super-admin`
//	go run ./cmd/admin create-user -email tester@nutriq.local -password '...'   # development only
package main

import (
	"context"
	"crypto/rand"
	"flag"
	"fmt"
	"math/big"
	"os"
	"slices"
	"strings"

	"golang.org/x/crypto/bcrypt"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
)

var roles = []string{"user", "admin", "nutrition_data_manager", "analyst"}

func main() {
	if len(os.Args) >= 2 && os.Args[1] == "super-admin" {
		if err := superAdmin(context.Background(), os.Args[2:]); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	if len(os.Args) >= 2 && os.Args[1] == "create-user" {
		createUser(os.Args[2:])
		return
	}
	if len(os.Args) < 2 || os.Args[1] != "grant-role" {
		fmt.Fprintln(os.Stderr, "usage: admin grant-role -email <email> -role <user|admin|nutrition_data_manager|analyst>")
		fmt.Fprintln(os.Stderr, "       ADMIN_PASSWORD=... admin super-admin -email <email> [-name <full name>]   (no password keeps the current one)")
		fmt.Fprintln(os.Stderr, "       admin create-user -email <email> -password <password> [-name <full name>]   (APP_ENV=development only)")
		os.Exit(2)
	}
	fs := flag.NewFlagSet("grant-role", flag.ExitOnError)
	email := fs.String("email", "", "account email")
	role := fs.String("role", "", "role to set")
	_ = fs.Parse(os.Args[2:])
	if *email == "" || !slices.Contains(roles, *role) {
		fs.Usage()
		os.Exit(2)
	}
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		fmt.Fprintln(os.Stderr, "DATABASE_URL is required")
		os.Exit(1)
	}
	ctx := context.Background()
	pool, err := database.Connect(ctx, url)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	defer pool.Close()
	n, err := db.New(pool).SetUserRoleByEmail(ctx, db.SetUserRoleByEmailParams{Email: *email, Role: *role})
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if n == 0 {
		fmt.Fprintln(os.Stderr, "no account with that email")
		os.Exit(1)
	}
	fmt.Println("role updated")
}

// createUser makes a verified password account for local testing, or resets the password and verifies an
// existing one. It refuses to run unless APP_ENV=development, so it cannot create accounts in production.
func createUser(args []string) {
	fs := flag.NewFlagSet("create-user", flag.ExitOnError)
	email := fs.String("email", "", "account email")
	password := fs.String("password", "", "password (at least 8 characters, a letter and a number); empty generates a readable one")
	name := fs.String("name", "Test User", "full name")
	_ = fs.Parse(args)
	e := strings.ToLower(strings.TrimSpace(*email))
	if *password == "" {
		*password = readablePassword()
	}
	if e == "" || !strings.Contains(e, "@") || len(*password) < 8 || len(*password) > 72 {
		fs.Usage()
		os.Exit(2)
	}
	if os.Getenv("APP_ENV") != "development" {
		fmt.Fprintln(os.Stderr, "create-user only runs with APP_ENV=development")
		os.Exit(1)
	}
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		fmt.Fprintln(os.Stderr, "DATABASE_URL is required")
		os.Exit(1)
	}
	hashBytes, err := bcrypt.GenerateFromPassword([]byte(*password), bcrypt.DefaultCost)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	hash := string(hashBytes)
	ctx := context.Background()
	pool, err := database.Connect(ctx, url)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	defer pool.Close()
	tx, err := pool.Begin(ctx)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := db.New(tx)
	action := "created"
	u, err := q.GetUserByEmail(ctx, e)
	switch {
	case database.IsNotFound(err):
		first := strings.Fields(*name)
		fn := *name
		if len(first) > 0 {
			fn = first[0]
		}
		u, err = q.CreateUser(ctx, db.CreateUserParams{Email: e, PasswordHash: &hash, FullName: *name, FirstName: fn, AuthProvider: "password", EmailVerified: true})
		if err == nil {
			err = q.EnsureSubscription(ctx, u.ID)
		}
		for _, doc := range []string{"terms", "privacy"} {
			if err == nil {
				err = q.RecordConsent(ctx, db.RecordConsentParams{UserID: u.ID, Document: doc, Version: envOr(strings.ToUpper(doc)+"_VERSION", "2026-12-28"), Source: "register"})
			}
		}
	case err == nil:
		action = "updated (password reset, email verified)"
		if err = q.SetPasswordHash(ctx, db.SetPasswordHashParams{ID: u.ID, PasswordHash: &hash}); err == nil {
			_, err = q.SetEmailVerified(ctx, u.ID)
		}
	}
	if err == nil {
		err = tx.Commit(ctx)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Printf("account %s\n  email:    %s\n  password: %s\n", action, e, *password)
}

func envOr(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

// readablePassword joins two food words and four digits, so it is easy to type on a phone.
func readablePassword() string {
	words := []string{"Jollof", "Plantain", "Egusi", "Suya", "Akara", "Ofada", "Moimoi", "Pepper", "Yam", "Rice", "Okra", "Zobo"}
	pick := func(n int64) int64 {
		v, err := rand.Int(rand.Reader, big.NewInt(n))
		if err != nil {
			panic(err)
		}
		return v.Int64()
	}
	return fmt.Sprintf("%s%s%04d", words[pick(int64(len(words)))], words[pick(int64(len(words)))], pick(10000))
}
