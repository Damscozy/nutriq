# ADR-001: Modular monolith

**Status:** Accepted

## Context
The product spans auth, profiles, preferences, food catalogue, meal planning, AI assistant, reminders, hydration,
progress, notifications and subscriptions. The team is small and the domains are tightly related (e.g. the
assistant's tools call meal planning and catalogue services).

## Decision
One Go binary for the HTTP API (`cmd/api`) and one for background jobs (`cmd/worker`), sharing `internal/`.
Each domain lives in `internal/<domain>` with the same internal shape:

- `service.go` — business logic behind a `Service` interface (unit-tested with fakes)
- `repository.go` — persistence interface + implementation using **sqlc**-generated queries (`internal/database/db`)
- `handler.go` — Chi HTTP handlers: decode → validate → call service → encode

Rules: handlers never touch SQL; domains talk to each other only through service interfaces injected in
`cmd/api/main.go` (no package-level globals); cross-domain transactions use a `database.TxRunner`.
Every query that touches user data is filtered by `user_id` taken from the authenticated context, never from
the request body.

## Consequences
Simple deployment and refactoring; modules can be extracted later (the AI assistant and worker are the most
likely candidates) because boundaries are already interface-based.
