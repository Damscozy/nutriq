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
| Server push notifications | `EAS_PROJECT_ID` (mobile build) + `EXPO_PUSH_ACCESS_TOKEN` (backend) | The app doesn't register a push token. Local meal and water reminders still work, since they're scheduled on the device. |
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

## Deployment notes

- Build the API image from `backend/Dockerfile` (distroless, non-root). Run `api` and `worker` (same image, entrypoint `/usr/local/bin/worker`).
- Set `APP_ENV=production`, a strong `JWT_SECRET`, `MAIL_DRIVER=smtp`, `DATABASE_URL` with TLS, and `TRUST_PROXY_HEADERS=true` only behind a trusted proxy.
- In production the food catalogue is not auto-seeded; run `/usr/local/bin/seed` once (or import verified data).
- Mobile: set `EXPO_PUBLIC_API_URL` per EAS environment (`eas.json` profiles). No secrets ship in the app.
