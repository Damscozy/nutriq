# NutriQ developer commands. Run `make help` for the list.
# Backend commands read services/api/.env (copy it from services/api/.env.example first).
SHELL := /bin/bash
API := services/api
MOBILE := apps/mobile
ENV := set -a; [ -f $(API)/.env ] && . $(API)/.env; set +a;

.DEFAULT_GOAL := help
.PHONY: help setup infra-up infra-down up down logs migrate migrate-down migrate-version seed api worker mobile \
        test test-api test-integration test-mobile lint fmt contracts smoke check

help: ## list commands
	@grep -hE '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-18s %s\n", $$1, $$2}'

setup: ## first-time setup: env templates, Go modules, mobile dependencies
	@[ -f .env ] || (cp .env.example .env && echo "created .env: set POSTGRES_PASSWORD and COMPOSE_DATABASE_URL")
	@[ -f $(API)/.env ] || (cp $(API)/.env.example $(API)/.env && echo "created $(API)/.env: set DATABASE_URL and JWT_SECRET")
	@[ -f $(MOBILE)/.env.local ] || (cp $(MOBILE)/.env.example $(MOBILE)/.env.local && echo "created $(MOBILE)/.env.local")
	cd $(API) && go mod download
	cd $(MOBILE) && npm ci

infra-up: ## start PostgreSQL and Redis only (for running the API on the host)
	docker compose up -d --wait postgres redis

infra-down: ## stop the containers (the database volume is kept)
	docker compose down

up: ## start PostgreSQL, Redis, API and worker in Docker
	docker compose up -d --build --wait

down: infra-down ## alias of infra-down

logs: ## follow API and worker logs
	docker compose logs -f api worker

migrate: ## apply pending migrations
	$(ENV) cd $(API) && go run ./cmd/migrate up

migrate-down: ## roll back the most recent migration
	$(ENV) cd $(API) && go run ./cmd/migrate down

migrate-version: ## print the current schema version
	$(ENV) cd $(API) && go run ./cmd/migrate version

seed: ## load the development food catalogue
	$(ENV) cd $(API) && go run ./cmd/seed

api: ## run the API on the host (needs infra-up)
	$(ENV) cd $(API) && go run ./cmd/api

worker: ## run the background worker on the host
	$(ENV) cd $(API) && go run ./cmd/worker

mobile: ## start the Expo dev server
	cd $(MOBILE) && npx expo start

test: test-api test-mobile ## unit tests for API and mobile

test-api: ## Go unit tests (integration tests skip without TEST_DATABASE_URL)
	cd $(API) && go test ./...

test-integration: ## Go tests incl. integration; TEST_DATABASE_URL must point at a disposable database
	@test -n "$(TEST_DATABASE_URL)" || (echo "set TEST_DATABASE_URL (its public schema is dropped)" && exit 1)
	@cd $(API) && TEST_DATABASE_URL=$(TEST_DATABASE_URL) go test -p 1 -count=1 ./... # @: keeps the URL (and password) out of the output

test-mobile: ## jest
	cd $(MOBILE) && npm test --silent

lint: ## go vet + gofmt check, TypeScript and ESLint
	cd $(API) && go vet ./...
	@cd $(API) && unformatted="$$(gofmt -l .)" && if [ -n "$$unformatted" ]; then echo "gofmt needed (make fmt): $$unformatted"; exit 1; fi
	cd $(MOBILE) && npm run typecheck && npm run lint

fmt: ## format Go code
	cd $(API) && gofmt -w .

contracts: ## copy the OpenAPI spec from packages/api-contracts into the API (served at /api/docs)
	cp packages/api-contracts/openapi.yaml $(API)/docs/api/openapi.yaml

smoke: ## end-to-end smoke test against a running API (set API_URL and API_LOG)
	./infrastructure/scripts/smoke.sh

check: contracts lint test ## what CI runs (add test-integration when a database is available)
