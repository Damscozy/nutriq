# NutriQ Architecture Overview

NutriQ is an AI-assisted personal nutrition platform: an Expo (React Native, TypeScript) mobile app and a Go
modular-monolith backend backed by PostgreSQL and Redis.

```mermaid
flowchart LR
  subgraph Device["Mobile app (Expo)"]
    UI["Screens (Expo Router)"] --> Hooks["Feature hooks"]
    Hooks --> RQ["TanStack Query cache (persisted)"]
    Hooks --> Z["Zustand stores (session, UI, outbox)"]
    RQ --> API["API client (fetch, refresh, retry)"]
    Z --> Outbox["Offline outbox"] --> API
    Notif["Local notification scheduler"] --> RQ
    TTS["expo-speech voice reminders"] --> Notif
  end
  API -->|"HTTPS /api/v1"| GW["Chi router + middleware"]
  subgraph Backend["Go API (cmd/api)"]
    GW --> Auth & Profiles & Foods & MealPlans & Assistant & Hydration & Progress & Reminders
    Assistant --> Tools["AI tool registry"] --> MealPlans & Foods & Profiles
    Assistant --> OpenAI["integrations/openai"]
    MealPlans --> Engine["Planning engine + nutrition validator"]
  end
  Backend --> PG[("PostgreSQL")]
  Backend --> Redis[("Redis: rate limit, locks, job queue")]
  Worker["Go worker (cmd/worker)"] --> PG & Redis
  Worker -->|"Expo Push API"| Device
```

## Repository layout

```
.
├── apps/mobile/              Expo app (React Native, TypeScript)
│   ├── src/app/              Routes (Expo Router): (auth), (onboarding), (tabs), detail screens
│   ├── src/features/<x>/     One feature each: domain/, data/, presentation/ and di.ts (see Mobile layers)
│   ├── src/components/       Shared UI (ui/, forms/, charts/, navigation/)
│   ├── src/services/         API client, query client, offline outbox, analytics, storage
│   ├── src/stores/           Zustand stores (preferences, network)
│   ├── src/theme/            Design tokens + ThemeProvider (light/dark)
│   ├── src/hooks/, utils/    Cross-feature hooks and pure helpers
│   └── src/types/api.ts      Re-exports @nutriq/api-contracts
├── services/api/             Go module (modular monolith)
│   ├── cmd/{api,worker,migrate,seed}
│   ├── internal/<module>/    Domain modules (see below)
│   ├── internal/database/    pgx pool, goose migrations runner, sqlc queries + generated code
│   ├── migrations/           Embedded goose SQL migrations
│   └── docs/api/             Embedded copy of the OpenAPI document (Swagger UI at /api/docs)
├── packages/api-contracts/   contract.md, openapi.yaml and TypeScript types: the single API source of truth
├── infrastructure/scripts/   smoke.sh (end-to-end check); infrastructure/docker/ for future images
├── docs/                     This file, database design, API conventions, development setup, deployment, ADRs
├── docker-compose.yml        PostgreSQL, Redis, API and worker for local development
└── Makefile                  Developer commands (`make help`)
```

## Mobile architecture

- **Routing:** Expo Router with `Stack.Protected` guards. The session state decides between `(auth)`, `verify-email`, `(onboarding)` and `(tabs)`, so the dashboard is unreachable before onboarding. Tabs: Home, My Plan, Assistant, Progress, Profile.
- **Features:** each `src/features/<x>` is split into domain, data and presentation (see [Mobile layers](#mobile-layers)).
- **Server state:** TanStack Query with an AsyncStorage persister (7-day cache, ADR-005) and `offlineFirst` network mode. Query keys are centralised in `services/query/client.ts`.
- **Client state:** Zustand for the session, preferences (theme) and the offline outbox (persisted).
- **API client:** one `fetch` wrapper (`services/api/client.ts`) that adds the bearer token, refreshes once on 401, retries idempotent requests, applies timeouts and turns error envelopes into a typed `ApiError` with a safe user message.
- **Secrets:** tokens live in SecureStore. AsyncStorage holds preferences and a cache of the user's own data, which stays out of cloud backups and is deleted at sign-out. The app holds no API keys; AI is reached only through the backend.
- **Design system:** tokens for colour, typography, spacing, radii, shadows, elevation, sizes and breakpoints in `theme/tokens.ts`. Components read them through `useTheme()`. `useResponsive()` and `Screen` cap content width on tablets and the web.

### Mobile layers

```
src/features/<x>/
├── domain/                 Plain TypeScript: no React, no Expo, no API
│   ├── models/             Types and what follows from them
│   ├── repositories/       Interfaces: what the feature needs from outside
│   ├── usecases/           `createXUseCases(repository)` and pure rules
│   └── validators/         zod schemas and form checks
├── data/
│   ├── datasources/        Device and SDK access (notifications, RevenueCat, files)
│   └── repositories/       `XRepositoryImpl.ts`, which carries out the interface
├── di.ts                   `xUseCases = createXUseCases(xRepository)`: the only place the two meet
└── presentation/
    ├── queries.ts          TanStack Query hooks around the use cases
    ├── state/              Zustand stores
    ├── viewmodels/         `useXViewModel()` returns `{ state, actions }`: ready text, choices, navigation
    ├── screens/            Draw `state` and call `actions`
    └── components/         The same, for parts of a screen
```

Calls go one way: screen, view model, use case, repository interface. The data layer sits behind that interface.

- A feature only has the folders it needs.
- API contract types (`@/types/api`) are used as domain models. There is one server and one contract, so a second set of
  the same types would only add mapping code.
- A component may keep state that is only about drawing, such as whether a field has focus.
- Anything two features draw belongs in `src/components`, which knows about no feature.
- `eslint.config.js` enforces the import rules, so `npm run lint` fails when a layer reaches into the wrong one.

## Backend architecture

One Go binary per role (`api`, `worker`, `migrate`, `seed`) built from one module. Modules under `internal/` talk to each other through Go interfaces and service structs, never through each other's tables. That keeps a later split possible (ADR-001).

| Module (`internal/…`) | Responsibility |
|---|---|
| `config` | Environment configuration and validation (fails fast on bad config) |
| `database` | Connection pool, migrations, transactions, sqlc queries (`queries/*.sql`, generated `db/`) |
| `middleware` | Request ID, recovery, security headers, CORS, privacy-safe access log, auth, rate limiting |
| `httpx` | Response envelopes, error codes, strict JSON decoding, validation helpers |
| `app` | Composition root: wires modules and routes (dependency injection by constructor) |
| `users`, `auth` | Accounts, export and deletion; sign-up, verification, JWT access and rotating refresh tokens |
| `profiles`, `preferences`, `onboarding` | Personal data, restrictions, onboarding flow |
| `nutrition` | Target calculations (Mifflin-St Jeor, macros, water) |
| `foods` | Food catalogue (child tables per nutrient, serving, allergen, ingredient, image), search, admin API with audit log |
| `nutrition` | Deterministic nutrition engine: unit conversion, totals, recipes, missing-data warnings (ADR-007) |
| `mealplans` | Planning engine, validator, reviews, meals, substitutions, schedule, dashboard |
| `assistant` (AI) | OpenAI tool-calling orchestrator, AI planner, insights (`integrations/openai` holds the HTTP client) |
| `tracking` (progress) | Hydration, weight, progress summary, reminder settings, devices |
| `notifications` | Mailer (SMTP or DEV MAILER) |
| `subscriptions` | Tiers, plans, entitlements, RevenueCat webhooks/sync and entitlement enforcement (ADR-008, [subscriptions.md](subscriptions.md)) |
| `platform` | Infrastructure adapters (Redis rate limiter) |
| `jobs` | Worker jobs |

Handlers decode and validate input, call a service and write an envelope. Services hold business rules. SQL lives only in `database/queries`. See [api-conventions.md](api-conventions.md) and [database-design.md](database-design.md).

## Architectural decisions
- [ADR-001 Modular monolith](adr/ADR-001-modular-monolith.md)
- [ADR-002 Authentication & sessions](adr/ADR-002-authentication.md)
- [ADR-003 AI orchestration & tool calling](adr/ADR-003-ai-orchestration.md)
- [ADR-004 Meal planning engine & nutrition data provenance](adr/ADR-004-meal-planning-and-nutrition-data.md)
- [ADR-005 Offline support & sync](adr/ADR-005-offline-sync.md)
- [ADR-006 Reminders & notifications](adr/ADR-006-reminders.md)
- [ADR-007 Food catalogue & nutrition engine](adr/ADR-007-food-catalogue-and-nutrition-engine.md)
- [ADR-008 Subscriptions through RevenueCat](adr/ADR-008-subscriptions-revenuecat.md)
