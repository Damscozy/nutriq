# NutriQ

AI-assisted personal nutrition and diet management: an Expo (React Native, TypeScript) app and a Go modular-monolith
API on PostgreSQL and Redis. Architecture and decisions: [`docs/architecture`](docs/architecture/README.md).
REST contract: [`docs/api/contract.md`](docs/api/contract.md) (OpenAPI served at `/api/docs`).

## Status

| Phase | Scope | State |
|---|---|---|
| 1. Foundations | Schema + migrations, auth, onboarding, profile, preferences, food catalogue, design system, navigation | ✅ |
| 2. Meal planning | Rule-based planning engine, nutrition validator, plan review/activation, meals (complete/skip with offline outbox), substitutions, schedule, dashboard; Home, My Plan, plan review and meal detail screens | ✅ |
| 3. AI assistant | OpenAI tool-calling orchestrator (10 tools), SSE chat with retry, AI planner producing validated draft plans; chat screens | ✅ (needs `OPENAI_API_KEY` to run) |
| 4. Daily life | Water and weight logging (offline outbox), progress summary + charts, AI insights, local meal/water reminders with snooze, quiet hours and missed-meal check-ins, opt-in voice read-out, profile editing, data export and account deletion | ✅ |

## What needs credentials

| Feature | Variable | Without it |
|---|---|---|
| AI assistant | `OPENAI_API_KEY` (backend only) | `/assistant/status` returns `configured:false`; AI endpoints return `503 AI_NOT_CONFIGURED`. Nothing is mocked. |
| Email delivery | `MAIL_DRIVER=smtp` + `SMTP_*` | **DEV MAILER**: verification and reset codes are printed in the API log. Refused when `APP_ENV=production`. |
| Server push notifications | `EAS_PROJECT_ID` (mobile build) | The app doesn't register a push token. Server push sending isn't built yet (see [deployment guide](docs/deployment.md#known-gaps)); local meal and water reminders work without it. |
| AI progress insights | `OPENAI_API_KEY` | `POST /progress/insights` returns `503 AI_NOT_CONFIGURED`; the Progress screen says so. |

## Run locally

### Backend (Docker)

```bash
cp .env.example .env                    # set POSTGRES_PASSWORD and the same value in COMPOSE_DATABASE_URL
cp backend/.env.example backend/.env    # set JWT_SECRET (openssl rand -base64 48)
docker compose up --build               # Postgres, Redis, API on :8080, worker
```

The API migrates on start and seeds the development food catalogue. Swagger UI: http://localhost:8080/api/docs

### Backend (without Docker)

Requires Go 1.26, PostgreSQL 16 and Redis 7.

```bash
cd backend
cp .env.example .env && $EDITOR .env
make run          # API
make worker       # background jobs
make test         # unit tests
make test-integration TEST_DATABASE_URL=postgres://…/nutriq_test   # drops and recreates that DB's public schema
make sqlc         # regenerate internal/database/db after editing SQL
```

### Mobile

Requires Node 22.

```bash
cd mobile
npm ci
cp .env.example .env.local   # EXPO_PUBLIC_API_URL; use your LAN IP on a physical device
npx expo start               # press i / a, or scan with a development build
npm run typecheck && npm run lint && npm test
```

The app uses native modules beyond Expo Go's set in later phases (notifications, secure store), so use a
development build: `npx eas-cli@latest build --profile development`.

## End-to-end check

With the API running locally and its log in a file (for example `make run 2>&1 | tee /tmp/api.log`):

```bash
API_URL=http://localhost:8080/api/v1 API_LOG=/tmp/api.log ./scripts/smoke.sh
```

It signs up a throwaway user and walks the main journey with 27 checks, from email verification to account deletion.

## Deployment

See [docs/deployment.md](docs/deployment.md). It covers the container image, production configuration, first release, mobile builds, a security and privacy checklist, and known gaps.
