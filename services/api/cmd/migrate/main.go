// Command migrate applies or rolls back the embedded database migrations.
//
//	migrate up       apply all pending migrations
//	migrate down     roll back the most recent migration
//	migrate version  print the current schema version
package main

import (
	"context"
	"fmt"
	"os"

	"github.com/nutriq/backend/internal/database"
)

func main() {
	cmd := "up"
	if len(os.Args) > 1 {
		cmd = os.Args[1]
	}
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		fail("DATABASE_URL is required")
	}
	ctx := context.Background()
	pool, err := database.Connect(ctx, url)
	if err != nil {
		fail(err.Error())
	}
	defer pool.Close()

	switch cmd {
	case "up":
		err = database.Migrate(ctx, pool)
	case "down":
		err = database.MigrateDown(ctx, pool)
	case "version", "status":
	default:
		fail("usage: migrate [up|down|version]")
	}
	if err != nil {
		fail(cmd + ": " + err.Error())
	}
	v, err := database.MigrationVersion(ctx, pool)
	if err != nil {
		fail("version: " + err.Error())
	}
	fmt.Printf("schema version %d\n", v)
}

func fail(msg string) {
	fmt.Fprintln(os.Stderr, msg)
	os.Exit(1)
}
