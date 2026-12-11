// Command admin performs operator tasks that must not be exposed over HTTP.
//
//	go run ./cmd/admin grant-role -email someone@example.com -role nutrition_data_manager
//	go run ./cmd/admin grant-role -email someone@example.com -role user   # revoke
package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"slices"

	"github.com/nutriq/backend/internal/database"
	"github.com/nutriq/backend/internal/database/db"
)

var roles = []string{"user", "admin", "nutrition_data_manager"}

func main() {
	if len(os.Args) < 2 || os.Args[1] != "grant-role" {
		fmt.Fprintln(os.Stderr, "usage: admin grant-role -email <email> -role <user|admin|nutrition_data_manager>")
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
