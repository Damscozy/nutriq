.DEFAULT_GOAL := help
SHELL := /bin/zsh

BACKEND_DIR := backend
CLOUDFLARE_DIR := backend/cloudflare
MOBILE_DIR := apps/mobile
APK_PATH := $(MOBILE_DIR)/android/app/build/outputs/apk/prod/release/app-prod-release.apk
DEV_APK_PATH := $(MOBILE_DIR)/android/app/build/outputs/apk/dev/release/app-dev-release.apk

.PHONY: help api api-dev api-prod api-otp-logs api-db api-stop swagger backend-test secrets-push deploy fund-dev-wallets \
	mobile ios android prebuild pods apk apk-dev apk-install apk-dev-install ota ota-dev mobile-verify mobile-format verify

help: ## Show all available SprayPay commands
	@awk 'BEGIN {FS = ":.*## "; printf "\nSprayPay Commands:\n\n"} /^[a-zA-Z0-9_-]+:.*?## / { printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2 } /^##@/ { printf "\n\033[1m%s\033[0m\n", substr($$0, 5) }' $(MAKEFILE_LIST)
	@echo ""

##@ Backend (Go + Cloudflare)

api: ## Start local Go API (in-memory store + Paystack/EnSend/FCM from .env)
	@cd $(BACKEND_DIR) && set -a && source .env && set +a && \
		DATABASE_URL="" REDIS_URL="" LOG_LEVEL=debug go run ./cmd/api

api-dev: ## Start local Go API using backend/.env.dev (in-memory store + Paystack/EnSend)
	@cd $(BACKEND_DIR) && set -a && source .env.dev && set +a && \
		DATABASE_URL="" REDIS_URL="" LOG_LEVEL=debug go run ./cmd/api

api-prod: ## Start local Go API using backend/.env.prod (Neon DATABASE_URL + prod config)
	@cd $(BACKEND_DIR) && set -a && source .env.prod && set +a && go run ./cmd/api

api-otp-logs: ## Start local Go API with OTPs printed in terminal (email disabled)
	@cd $(BACKEND_DIR) && set -a && source .env && set +a && \
		ENSEND_API_KEY="" SMTP_HOST="" DATABASE_URL="" REDIS_URL="" LOG_LEVEL=debug go run ./cmd/api

api-db: ## Start local Go API using full backend/.env (including DATABASE_URL & REDIS_URL)
	@cd $(BACKEND_DIR) && set -a && source .env && set +a && go run ./cmd/api

api-stop: ## Kill any process listening on port 8080
	@lsof -ti :8080 | xargs kill -9 2>/dev/null || true

swagger: ## Sync backend/docs/openapi.yaml from Go routes
	@cd $(BACKEND_DIR) && go run ./cmd/openapi-sync

backend-test: ## Format, vet, and run all Go backend tests
	@cd $(BACKEND_DIR) && gofmt -w . && go vet ./... && go test -count=1 ./...

secrets-push: ## Push Neon, Paystack, and EnSend secrets from backend/.env.prod to Cloudflare Worker
	@node -e 'const fs=require("fs");const keys=new Set(["DATABASE_URL","PAYSTACK_SECRET_KEY","PAYSTACK_CALLBACK_URL","ENSEND_API_KEY","SMTP_HOST","SMTP_PORT","SMTP_USERNAME","SMTP_PASSWORD","EMAIL_FROM","FIREBASE_PROJECT_ID","ADMIN_API_SECRET"]);const out={};for(const l of fs.readFileSync("$(BACKEND_DIR)/.env.prod","utf8").split(/\r?\n/)){const eq=l.indexOf("=");if(eq<=0)continue;const k=l.slice(0,eq).trim();if(!keys.has(k))continue;let v=l.slice(eq+1).trim();if((v.startsWith("\"")&&v.endsWith("\""))||(v.startsWith("\x27")&&v.endsWith("\x27")))v=v.slice(1,-1);if(v)out[k]=v;}fs.writeFileSync("/tmp/cf_secrets.json",JSON.stringify(out));'
	@cd $(CLOUDFLARE_DIR) && npx wrangler secret bulk /tmp/cf_secrets.json; rc=$$?; rm -f /tmp/cf_secrets.json; exit $$rc

deploy: swagger ## Sync OpenAPI spec and deploy backend to Cloudflare
	@cd $(CLOUDFLARE_DIR) && npx wrangler deploy

fund-dev-wallets: ## Credit ada@spraypay.ng and adeyeyeadedamola@gmail.com with ₦1,000,000 each (non-live Paystack only)
	@set -a && source $(BACKEND_DIR)/.env.prod && set +a && \
	for email in ada@spraypay.ng adeyeyeadedamola@gmail.com; do \
		echo "Funding $$email..."; \
		curl -sS -X POST https://spraypay-api.oainbloom27.workers.dev/api/v1/admin/wallets/credit \
			-H "Content-Type: application/json" \
			-H "X-Admin-Secret: $$ADMIN_API_SECRET" \
			-d "{\"identifier\":\"$$email\",\"amountKobo\":100000000,\"currency\":\"NGN\",\"description\":\"Manual wallet funding (₦1,000,000)\"}"; \
		echo ""; \
	done

##@ Mobile (Expo / iOS / Android)

mobile: ## Start Expo dev server (Metro)
	@cd $(MOBILE_DIR) && npm start

ios: ## Build and run iOS app on simulator/device
	@cd $(MOBILE_DIR) && npm run ios

android: ## Build and run Android app on emulator/device
	@cd $(MOBILE_DIR) && npm run android

prebuild: ## Regenerate native ios/ and android/ projects
	@cd $(MOBILE_DIR) && npx expo prebuild --clean

pods: ## Install iOS CocoaPods dependencies
	@cd $(MOBILE_DIR) && npx pod-install

apk: ## Build Android prod release APK (points to production API, hides dev views)
	@cd $(MOBILE_DIR)/android && \
		APP_FLAVOR=prod \
		EXPO_PUBLIC_APP_FLAVOR=prod \
		EXPO_PUBLIC_APP_ENV=production \
		EXPO_PUBLIC_API_URL=https://spraypay-api.oainbloom27.workers.dev \
		EXPO_PUBLIC_WS_URL=wss://spraypay-api.oainbloom27.workers.dev \
		EXPO_PUBLIC_USE_MOCK_AUTH=false \
		./gradlew assembleProdRelease -x uploadCrashlyticsMappingFileProdRelease
	@ls -lh "$(APK_PATH)"

apk-dev: ## Build Android dev flavor APK (com.spraypay.app.dev, Remote Config dev_* env)
	@cd $(MOBILE_DIR)/android && \
		APP_FLAVOR=dev \
		EXPO_PUBLIC_APP_FLAVOR=dev \
		EXPO_PUBLIC_APP_ENV=development \
		EXPO_PUBLIC_USE_MOCK_AUTH=false \
		./gradlew assembleDevRelease -x uploadCrashlyticsMappingFileDevRelease
	@ls -lh "$(DEV_APK_PATH)"

apk-install: ## Install built prod release APK on connected Android device
	@adb install -r "$(APK_PATH)"

apk-dev-install: ## Install built dev release APK on connected Android device
	@adb install -r "$(DEV_APK_PATH)"

ota: ## Publish production OTA update via EAS Update
	@cd $(MOBILE_DIR) && \
		APP_FLAVOR=prod \
		EXPO_PUBLIC_APP_FLAVOR=prod \
		EXPO_PUBLIC_APP_ENV=production \
		EXPO_PUBLIC_API_URL=https://spraypay-api.oainbloom27.workers.dev \
		EXPO_PUBLIC_WS_URL=wss://spraypay-api.oainbloom27.workers.dev \
		EXPO_PUBLIC_USE_MOCK_AUTH=false \
		npx eas-cli update --channel production --environment production --platform android --message "Production OTA update" --non-interactive

ota-dev: ## Publish dev flavor OTA update via EAS Update
	@cd $(MOBILE_DIR) && \
		APP_FLAVOR=dev \
		EXPO_PUBLIC_APP_FLAVOR=dev \
		EXPO_PUBLIC_APP_ENV=development \
		EXPO_PUBLIC_USE_MOCK_AUTH=false \
		npx eas-cli update --channel development --environment development --platform android --message "Development OTA update" --non-interactive

mobile-format: ## Format mobile TypeScript/TSX files with Prettier
	@cd $(MOBILE_DIR) && npm run format

mobile-verify: ## Run mobile typecheck, lint, format:check, and Jest tests
	@cd $(MOBILE_DIR) && npm run verify

##@ All

verify: backend-test mobile-verify ## Run all backend and mobile checks
