.DEFAULT_GOAL := help
SHELL := /bin/bash

API := services/api
MOBILE := apps/mobile
APK := $(MOBILE)/android/app/build/outputs/apk/release/app-release.apk
ENV := set -a; [ -f $(API)/.env ] && . $(API)/.env; set +a;

.PHONY: help setup infra-up infra-down up down logs migrate migrate-down migrate-version seed sqlc \
	run api api-stop test-user worker backend-test test-api test-integration fmt contracts smoke email-samples \
	mobile ios android web deploy prebuild pods apk apk-install ota ota-preview ota-dev eas-build-dev eas-build-preview eas-build-prod export-check test-mobile mobile-verify \
	test lint check verify

help: ## Show all available NutriQ commands
	@awk 'BEGIN {FS = ":.*## "; printf "\nNutriQ Commands:\n\n"} /^[a-zA-Z0-9_-]+:.*?## / { printf "  \033[36m%-18s\033[0m %s\n", $$1, $$2 } /^##@/ { printf "\n\033[1m%s\033[0m\n", substr($$0, 5) }' $(MAKEFILE_LIST)
	@echo ""

##@ Setup & Infrastructure

setup: ## First-time setup: env templates, Go modules, mobile dependencies
	@[ -f .env ] || (pw=$$(openssl rand -hex 16); \
		sed "s|<POSTGRES_PASSWORD>|$$pw|g" .env.example > .env; \
		[ -f $(API)/.env ] || sed -e "s|<POSTGRES_PASSWORD>|$$pw|g" -e "s|^JWT_SECRET=.*|JWT_SECRET=$$(openssl rand -hex 32)|" \
			$(API)/.env.example > $(API)/.env; \
		echo "created .env and $(API)/.env with a random local database password and JWT_SECRET")
	@[ -f $(API)/.env ] || (sed "s|^JWT_SECRET=.*|JWT_SECRET=$$(openssl rand -hex 32)|" $(API)/.env.example > $(API)/.env; \
		echo "created $(API)/.env: put the POSTGRES_PASSWORD from .env into DATABASE_URL")
	@[ -f $(MOBILE)/.env.local ] || (cp $(MOBILE)/.env.example $(MOBILE)/.env.local && echo "created $(MOBILE)/.env.local")
	@cd $(API) && go mod download
	@cd $(MOBILE) && npm ci

infra-up: ## Start PostgreSQL and Redis only (for running the API on the host)
	@docker compose up -d --wait postgres redis

infra-down: ## Stop the containers (database volume is kept)
	@docker compose down

up: ## Start PostgreSQL, Redis, API and worker in Docker
	@docker compose up -d --build --wait

down: infra-down ## Alias of infra-down

logs: ## Follow API and worker logs
	@docker compose logs -f api worker

##@ Backend (Go API & Worker)

migrate: ## Apply pending database migrations
	@$(ENV) cd $(API) && go run ./cmd/migrate up

migrate-down: ## Roll back the most recent database migration
	@$(ENV) cd $(API) && go run ./cmd/migrate down

migrate-version: ## Print the current database schema version
	@$(ENV) cd $(API) && go run ./cmd/migrate version

test-user: ## Create (or reset) a verified local test account and print its password (EMAIL=... to choose the address)
	@$(ENV) cd $(API) && go run ./cmd/admin create-user -email $(or $(EMAIL),tester@nutriq.local)

seed: ## Load the development food catalogue
	@$(ENV) cd $(API) && go run ./cmd/seed

sqlc: ## Regenerate Go database code with sqlc
	@cd $(API) && go run github.com/sqlc-dev/sqlc/cmd/sqlc@v1.31.1 generate

run: infra-up api-stop ## Start Postgres + Redis in Docker, then the API and worker on the host (Ctrl-C stops both)
	@cd $(API) && go build -o bin/ ./cmd/api ./cmd/worker
	@echo "API on http://localhost:8080 (verification codes and reset links print below)"
	@$(ENV) cd $(API) && (bin/worker & W=$$!; trap 'kill $$W 2>/dev/null' EXIT INT TERM; bin/api)

api: infra-up api-stop ## Start Postgres + Redis, then only the Go API on the host
	@$(ENV) cd $(API) && go run ./cmd/api

api-stop: ## Free port 8080 (stops the Docker api/worker and any host process on it)
	@docker compose stop api worker >/dev/null 2>&1 || true
	@lsof -ti :8080 | xargs kill -9 2>/dev/null || true

worker: ## Run the background worker on the host
	@$(ENV) cd $(API) && go run ./cmd/worker

backend-test: ## Format, vet and run all Go tests
	@cd $(API) && gofmt -w . && go vet ./... && go test -count=1 ./...

test-api: ## Run Go unit tests (integration tests skip without TEST_DATABASE_URL)
	@cd $(API) && go test ./...

test-integration: ## Run Go tests incl. integration (requires TEST_DATABASE_URL)
	@test -n "$(TEST_DATABASE_URL)" || (echo "set TEST_DATABASE_URL (its public schema is dropped)" && exit 1)
	@cd $(API) && TEST_DATABASE_URL=$(TEST_DATABASE_URL) go test -p 1 -count=1 ./...

fmt: ## Format Go code
	@cd $(API) && gofmt -w .

contracts: ## Copy OpenAPI spec from packages/api-contracts into the API
	@cp packages/api-contracts/openapi.yaml $(API)/docs/api/openapi.yaml

smoke: ## End-to-end smoke test against a running API (set API_URL and API_LOG)
	@./infrastructure/scripts/smoke.sh

email-samples: ## Send every email template to one address through Ensend (TO=you@example.com; asks for the key)
	@test -n "$(TO)" || (echo "set TO=you@example.com" && exit 1)
	@[ -n "$$ENSEND_API_KEY" ] || { read -rsp "Ensend live secret (hidden): " ENSEND_API_KEY; echo; }; export ENSEND_API_KEY; \
		export MAIL_FROM="$$(sed -nE 's/.*"MAIL_FROM": *"([^"]+)".*/\1/p' $(API)/cloudflare/wrangler.jsonc)"; \
		cd $(API) && EMAIL_SAMPLES_TO="$(TO)" go test -count=1 -v -run TestSendSamples ./internal/notifications/email

##@ Mobile (Expo / iOS / Android / Web)

mobile: ## Start Expo dev server (Metro)
	@cd $(MOBILE) && npm start

ios: ## Build and run iOS app on simulator/device
	@cd $(MOBILE) && npm run ios

android: ## Build and run Android app on emulator/device
	@cd $(MOBILE) && npm run android

web: ## Start Expo dev server for web
	@cd $(MOBILE) && npm run web

prebuild: ## Regenerate native ios/ and android/ projects
	@cd $(MOBILE) && npx expo prebuild --clean

pods: ## Install iOS CocoaPods dependencies
	@cd $(MOBILE) && npx pod-install

deploy: ## Deploy the API to Cloudflare (docs/deployment.md)
	@cd $(API)/cloudflare && npm ci --silent && npm run deploy

# --no-daemon: a reused Gradle process runs out of class memory on the Android build.
apk ota ota-preview ota-dev: API_URL ?= https://nutriq-api.oainbloom27.workers.dev/api/v1
apk: CHANNEL ?= production
apk: ## Build a release APK that uses the live server (API_URL=https://… for another one, CHANNEL=preview for a test app)
	@case "$(API_URL)" in https://*) ;; *) echo "set API_URL=https://your-server/api/v1 (Android release builds block http)"; exit 1;; esac
	@cd $(MOBILE) && UPDATE_CHANNEL=$(CHANNEL) npx expo prebuild -p android --no-install
	@cd $(MOBILE)/android && UPDATE_CHANNEL=$(CHANNEL) EXPO_PUBLIC_API_URL="$(API_URL)" ./gradlew --no-daemon assembleRelease
	@ls -lh "$(APK)"

apk-install: ## Install the built APK on a connected Android device
	@adb install -r "$(APK)"

ota: ## Publish production OTA update via EAS Update
	@cd $(MOBILE) && UPDATE_CHANNEL=production EXPO_PUBLIC_API_URL="$(API_URL)" npx eas-cli update --channel production --environment production --message "Production OTA update" --non-interactive

ota-preview: ## Publish preview OTA update via EAS Update
	@cd $(MOBILE) && UPDATE_CHANNEL=preview EXPO_PUBLIC_API_URL="$(API_URL)" npx eas-cli update --channel preview --environment preview --message "Preview OTA update" --non-interactive

ota-dev: ## Publish development OTA update via EAS Update
	@cd $(MOBILE) && UPDATE_CHANNEL=development EXPO_PUBLIC_API_URL="$(API_URL)" npx eas-cli update --channel development --environment development --message "Development OTA update" --non-interactive

eas-build-dev: ## Build development client via EAS Build
	@cd $(MOBILE) && npx eas-cli build --profile development --non-interactive

eas-build-preview: ## Build preview APK/IPA via EAS Build
	@cd $(MOBILE) && npx eas-cli build --profile preview --non-interactive

eas-build-prod: ## Build production binary via EAS Build
	@cd $(MOBILE) && npx eas-cli build --profile production --non-interactive

export-check: ## Verify iOS and Android JS bundle export
	@cd $(MOBILE) && npm run export:check

test-mobile: ## Run mobile Jest tests
	@cd $(MOBILE) && npm test --silent

mobile-verify: ## Run mobile typecheck, lint, and Jest tests
	@cd $(MOBILE) && npm run typecheck && npm run lint && npm test --silent

##@ All

test: test-api test-mobile ## Run unit tests for API and mobile

lint: ## Run go vet, gofmt check, TypeScript typecheck, and ESLint
	@cd $(API) && go vet ./...
	@cd $(API) && unformatted="$$(gofmt -l .)" && if [ -n "$$unformatted" ]; then echo "gofmt needed (make fmt): $$unformatted"; exit 1; fi
	@cd $(MOBILE) && npm run typecheck && npm run lint

check: contracts lint test ## Run CI checks (contracts, lint, unit tests)

verify: check ## Alias of check
