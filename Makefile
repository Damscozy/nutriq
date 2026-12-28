.DEFAULT_GOAL := help
SHELL := /bin/bash

API := backend
MOBILE := apps/mobile
ADMIN := apps/admin
LANDING := apps/landing
APK_DIR := $(MOBILE)/android/app/build/outputs/apk
APK := $(APK_DIR)/prod/release/app-prod-release.apk
DEV_APK := $(APK_DIR)/dev/release/app-dev-release.apk
PROD_API_URL := https://nutriq-api.oainbloom27.workers.dev/api/v1
API_URL ?= $(PROD_API_URL)
ENV := set -a; [ -f $(API)/.env ] && . $(API)/.env; set +a;

.PHONY: help setup infra-up infra-down up down logs migrate migrate-down migrate-version seed sqlc \
	run api api-stop test-user super-admin worker backend-test test-api test-integration fmt contracts smoke email-samples admin admin-build test-admin landing landing-build test-landing \
	mobile ios android web deploy prebuild pods android-key apk apk-dev apk-install apk-dev-install ota ota-preview ota-dev eas-build-dev eas-build-preview eas-build-prod export-check test-mobile mobile-verify \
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

# Everything secret is typed at a hidden prompt, so it stays out of the shell history and the process list.
super-admin: ## Create an account with every admin right, or give it to an existing one (EMAIL=... NAME="...")
	@test -n "$(EMAIL)" || (echo 'usage: make super-admin EMAIL=you@example.com NAME="Your Name"' && exit 1)
	@$(ENV) read -rsp "Live database address, DATABASE_URL (hidden; empty uses the local database): " url; echo; \
		[ -z "$$url" ] || export DATABASE_URL="$$url"; \
		read -rsp "Password for $(EMAIL) (hidden; empty keeps the one the account has): " ADMIN_PASSWORD; echo; \
		if [ -n "$$ADMIN_PASSWORD" ]; then read -rsp "The same password again: " again; echo; \
			[ "$$again" = "$$ADMIN_PASSWORD" ] || { echo "The passwords differ. Nothing was changed."; exit 1; }; fi; \
		export ADMIN_PASSWORD; cd $(API) && go run ./cmd/admin super-admin -email "$(EMAIL)" -name "$(NAME)"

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

##@ Admin dashboard (docs/admin-dashboard.md)

$(ADMIN)/node_modules: $(ADMIN)/package-lock.json
	@cd $(ADMIN) && npm ci && touch node_modules

admin: $(ADMIN)/node_modules ## Start the admin dashboard on http://localhost:5174/admin/ (needs the API: make run)
	@cd $(ADMIN) && npm run dev

admin-build: $(ADMIN)/node_modules ## Build the admin dashboard into the files the Worker serves
	@cd $(ADMIN) && npm run build

test-admin: $(ADMIN)/node_modules ## Typecheck and test the admin dashboard
	@cd $(ADMIN) && npm run typecheck && npm test

##@ Landing page (docs/landing-page.md)

$(LANDING)/node_modules: $(LANDING)/package-lock.json
	@cd $(LANDING) && npm ci && touch node_modules

landing: $(LANDING)/node_modules ## Start the landing page on http://localhost:5175
	@cd $(LANDING) && npm run dev

landing-build: $(LANDING)/node_modules ## Build the landing page into the files the Worker serves
	@cd $(LANDING) && npm run build

test-landing: $(LANDING)/node_modules ## Typecheck and test the landing page
	@cd $(LANDING) && npm run typecheck && npm test

deploy: admin-build landing-build ## Deploy the API, the admin dashboard and the landing page to Cloudflare (docs/deployment.md)
	@cd $(API)/cloudflare && npm ci --silent && npm run deploy

##@ Mobile (Expo / iOS / Android / Web)

mobile: ## Start Expo dev server (Metro)
	@cd $(MOBILE) && npm start

ios: ## Build and run the iOS dev app, NutriQ (Dev), on simulator/device
	@cd $(MOBILE) && npm run ios

android: ## Build and run Android app on emulator/device
	@cd $(MOBILE) && npm run android

web: ## Start Expo dev server for web
	@cd $(MOBILE) && npm run web

prebuild: ## Regenerate native ios/ and android/ projects
	@cd $(MOBILE) && npx expo prebuild --clean

pods: ## Install iOS CocoaPods dependencies
	@cd $(MOBILE) && npx pod-install

# $(1) flavor, $(2) Gradle task, $(3) app environment. --no-daemon: a reused Gradle process runs out of class memory on the Android build.
define build_apk
	@case "$(API_URL)" in https://*) ;; *) echo "API_URL must be https:// (Android release builds block http)"; exit 1;; esac
	@# Prebuild recreates android/, so set the built APKs aside: building one flavor must not lose the other.
	@keep=$$(mktemp -d); [ ! -d $(APK_DIR) ] || mv $(APK_DIR) $$keep/apk; \
		(cd $(MOBILE) && APP_FLAVOR=$(1) npx expo prebuild -p android --no-install); status=$$?; \
		[ ! -d $$keep/apk ] || { mkdir -p $(dir $(APK_DIR)) && mv $$keep/apk $(APK_DIR); }; exit $$status
	@cd $(MOBILE)/android && APP_FLAVOR=$(1) EXPO_PUBLIC_APP_ENV=$(3) EXPO_PUBLIC_API_URL="$(API_URL)" ./gradlew --no-daemon $(2)
endef

android-key: ## Create the private key that signs Android release builds (once; keep a backup)
	@./infrastructure/scripts/android-key.sh

apk: ## Build the prod release APK that uses the live server (defaults to PROD_API_URL; override with API_URL=https://...)
	@key="$${NUTRIQ_ANDROID_KEY:-$$HOME/.nutriq/android-release.properties}"; \
	allow_debug=0; \
	if [ ! -f "$$key" ]; then \
		echo "Warning: release key missing ($$key); building prod APK with debug signing."; \
		allow_debug=1; \
	fi; \
	ALLOW_DEBUG_SIGNING=$$allow_debug $(MAKE) -s _apk-build
	@key="$${NUTRIQ_ANDROID_KEY:-$$HOME/.nutriq/android-release.properties}"; \
	allow_debug=0; [ -f "$$key" ] || allow_debug=1; \
	cd $(MOBILE) && ALLOW_DEBUG_SIGNING=$$allow_debug node scripts/check-release.js "$(CURDIR)/$(APK)"
	@# Turns the hidden names in a crash report back into real ones, for this APK only. Never share it.
	@gzip -c $(MOBILE)/android/app/build/outputs/mapping/prodRelease/mapping.txt > "$(dir $(APK))mapping.txt.gz"
	@ls -lh "$(CURDIR)/$(APK)"

_apk-build:
	$(call build_apk,prod,assembleProdRelease,production)

apk-dev: ## Build the dev release APK: NutriQ (Dev), com.nutriq.app.dev, installs beside the real app
	$(call build_apk,dev,assembleDevRelease,development)
	@ls -lh "$(CURDIR)/$(DEV_APK)"

apk-install: ## Install the built prod APK on a connected Android device
	@adb install -r "$(APK)"

apk-dev-install: ## Install the built dev APK on a connected Android device
	@adb install -r "$(DEV_APK)"

# $(1) app environment. Builds the same update first and stops if it would give away a secret.
define check_ota
	@cd $(MOBILE) && rm -rf dist/check && APP_FLAVOR=prod EXPO_PUBLIC_APP_ENV=$(1) EXPO_PUBLIC_API_URL="$(API_URL)" \
		npx expo export --platform android --platform ios --output-dir dist/check && node scripts/check-release.js dist/check; \
		status=$$?; rm -rf dist/check; exit $$status
endef

ota: ## Publish production OTA update via EAS Update
	$(call check_ota,production)
	@cd $(MOBILE) && APP_FLAVOR=prod EXPO_PUBLIC_APP_ENV=production EXPO_PUBLIC_API_URL="$(API_URL)" npx eas-cli update --channel production --environment production --message "Production OTA update" --non-interactive

ota-preview: ## Publish preview OTA update via EAS Update
	$(call check_ota,preview)
	@cd $(MOBILE) && APP_FLAVOR=prod EXPO_PUBLIC_APP_ENV=preview EXPO_PUBLIC_API_URL="$(API_URL)" npx eas-cli update --channel preview --environment preview --message "Preview OTA update" --non-interactive

ota-dev: ## Publish development OTA update via EAS Update
	@cd $(MOBILE) && APP_FLAVOR=dev EXPO_PUBLIC_APP_ENV=development EXPO_PUBLIC_API_URL="$(API_URL)" npx eas-cli update --channel development --environment development --message "Development OTA update" --non-interactive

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

test: test-api test-mobile test-admin test-landing ## Run unit tests for API, mobile, the admin dashboard and the landing page

lint: ## Run go vet, gofmt check, TypeScript typecheck, and ESLint
	@cd $(API) && go vet ./...
	@cd $(API) && unformatted="$$(gofmt -l .)" && if [ -n "$$unformatted" ]; then echo "gofmt needed (make fmt): $$unformatted"; exit 1; fi
	@cd $(MOBILE) && npm run typecheck && npm run lint

check: contracts lint test ## Run CI checks (contracts, lint, unit tests)

verify: check ## Alias of check
