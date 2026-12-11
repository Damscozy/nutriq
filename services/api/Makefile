# Point TEST_DATABASE_URL at a disposable database, e.g. export it in your shell.

.PHONY: run worker seed test test-integration sqlc lint build
run:            ## run the API with services/api/.env (or ./.env)
	set -a; . ./.env; set +a; go run ./cmd/api
worker:
	set -a; . ./.env; set +a; go run ./cmd/worker
seed:
	set -a; . ./.env; set +a; go run ./cmd/seed
build:
	go build ./...
test:           ## unit tests (integration tests skip without TEST_DATABASE_URL)
	go test ./...
test-integration: ## needs TEST_DATABASE_URL for a disposable Postgres database; its public schema is dropped
	@test -n "$(TEST_DATABASE_URL)" || (echo 'set TEST_DATABASE_URL' && exit 1)
	TEST_DATABASE_URL=$(TEST_DATABASE_URL) go test -p 1 ./...
sqlc:
	go run github.com/sqlc-dev/sqlc/cmd/sqlc@v1.31.1 generate
lint:
	go vet ./...
