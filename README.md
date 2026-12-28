# NutriQ

AI-assisted personal nutrition and diet management: an Expo (React Native, TypeScript) app and a Go modular-monolith
API on PostgreSQL and Redis.

| Read | For |
|---|---|
| [docs/development-setup.md](docs/development-setup.md) | Running everything locally |
| [docs/architecture.md](docs/architecture.md) | Repository layout, mobile and backend architecture, [ADRs](docs/adr/) |
| [docs/api-conventions.md](docs/api-conventions.md) | Versioning, envelopes, errors, pagination, validation |
| [docs/mobile-security.md](docs/mobile-security.md) | What protects the app, the Android release key, crash reports |
| [docs/database-design.md](docs/database-design.md) | Conventions, schema, connection pool, migrations |
| [docs/deployment.md](docs/deployment.md) | Production deployment and security checklist |
| [docs/admin-dashboard.md](docs/admin-dashboard.md) | The admin dashboard: opening it, roles, prices, feature switches |
| [docs/messages.md](docs/messages.md) | Notifications and newsletters from the dashboard, Firebase setup |
| [docs/landing-page.md](docs/landing-page.md) | The public landing page and its store links |
| [packages/api-contracts](packages/api-contracts/) | The API contract, OpenAPI spec and shared TypeScript types |

```
apps/mobile/            Expo app          services/api/        Go API, worker, migrations
apps/admin/             Admin dashboard   apps/landing/        Landing page
packages/api-contracts/ API contract      infrastructure/      scripts (smoke test)
```

## Status

| Phase | Scope | State |
|---|---|---|
| 1. Foundations | Schema + migrations, auth, onboarding, profile, preferences, food catalogue, design system, navigation | ✅ |
| 2. Meal planning | Rule-based planning engine, nutrition validator, plan review/activation, meals (complete/skip with offline outbox), substitutions, schedule, dashboard; Home, My Plan, plan review and meal detail screens | ✅ |
| 3. AI assistant | OpenAI tool-calling orchestrator (10 tools), SSE chat with retry, AI planner producing validated draft plans; chat screens | ✅ (needs `OPENAI_API_KEY` to run) |
| 4. Daily life | Water and weight logging (offline outbox), progress summary + charts, AI insights, local meal/water reminders with snooze, quiet hours and missed-meal check-ins, opt-in voice read-out, profile editing, data export and account deletion | ✅ |
| Roadmap Phase 3. Food catalogue | 102 foods (USDA FDC SR Legacy values plus labelled Nigerian dish estimates), 22 nutrients with provenance, category tree, per-food servings, Nigerian-spelling search with filters, allergy-aware eligibility, favourites, background CSV/JSON imports, deterministic nutrition and recipe engine, admin API with audit log; discovery, search, category, detail and favourites screens (ADR-007) | ✅ |
| Roadmap Phase 12. Subscriptions | Plus and Premium in-app subscriptions through RevenueCat: paywall, plan selector, restore, management and success screens; backend-verified entitlements, authenticated idempotent webhooks, sync/restore, AI message allowance and feature gates ([docs](docs/subscriptions.md), ADR-008) | ✅ code (store sandbox not yet tested) |

## What needs credentials

| Feature | Variable | Without it |
|---|---|---|
| AI assistant | `OPENAI_API_KEY` (backend only) | `/assistant/status` returns `configured:false`; AI endpoints return `503 AI_NOT_CONFIGURED`. Nothing is mocked. |
| Email delivery | `MAIL_DRIVER=ensend` + `ENSEND_API_KEY`, or `MAIL_DRIVER=smtp` + `SMTP_*` | **DEV MAILER**: verification and reset codes are printed in the API log. Refused when `APP_ENV=production`. |
| Notifications from the dashboard | `apps/mobile/google-services.json` and a Firebase key uploaded to Expo ([docs](docs/messages.md)) | Android phones can't register, so the dashboard counts no phones. Local meal and water reminders work without it. |
| Food catalogue admin | a user with role `admin` or `nutrition_data_manager` (`go run ./cmd/admin grant-role`) | `/admin/*` returns 403. |
| Store prices in the admin dashboard | `REVENUECAT_V2_API_KEY` + `REVENUECAT_PROJECT_ID` (API) | The Prices page says it isn't set up; the rest of the dashboard works ([docs](docs/admin-dashboard.md)). |
| In-app subscriptions | `REVENUECAT_SECRET_API_KEY`, `REVENUECAT_WEBHOOK_AUTH` (API); `EXPO_PUBLIC_REVENUECAT_IOS_KEY`/`_ANDROID_KEY` (app); store products | The API refuses webhooks and reports `purchases_enabled:false`; the paywall shows plans but says purchases are unavailable. Everyone stays on Free. |
| AI progress insights | `OPENAI_API_KEY` | `POST /progress/insights` returns `503 AI_NOT_CONFIGURED`; the Progress screen says so. |

## Run locally

Full guide: [docs/development-setup.md](docs/development-setup.md). In short:

```bash
make setup      # env files from templates (random local database password and JWT_SECRET), Go modules, npm packages
make run        # PostgreSQL and Redis in Docker, API (:8080) and worker on the host
make mobile     # Expo dev server (use a development build: notifications and secure storage are native)
make test lint  # Go + jest tests, vet/gofmt/tsc/eslint
make help       # every command
```

## End-to-end check

With the API running locally and its log in a file (for example `make api 2>&1 | tee /tmp/api.log`):

```bash
API_URL=http://localhost:8080/api/v1 API_LOG=/tmp/api.log ./infrastructure/scripts/smoke.sh
```

It signs up a throwaway user and walks the main journey with 27 checks, from email verification to account deletion.

## Deployment

See [docs/deployment.md](docs/deployment.md). It covers the container image, production configuration, first release, mobile builds, a security and privacy checklist, and known gaps.
