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
| Path | Purpose |
|---|---|
| `backend/` | Go module: `cmd/api`, `cmd/worker`, `internal/<domain>`, `migrations/`, `docs/api/openapi.yaml` |
| `mobile/` | Expo app: `src/app` (routes), `src/features/<domain>`, `src/components`, `src/services`, … |
| `docs/api/contract.md` | Binding REST contract shared by both sides |
| `docs/architecture/` | This overview + ADRs |
| `docker-compose.yml` | Postgres, Redis, API, worker for local development |

## Architectural decisions
- [ADR-001 Modular monolith](ADR-001-modular-monolith.md)
- [ADR-002 Authentication & sessions](ADR-002-authentication.md)
- [ADR-003 AI orchestration & tool calling](ADR-003-ai-orchestration.md)
- [ADR-004 Meal planning engine & nutrition data provenance](ADR-004-meal-planning-and-nutrition-data.md)
- [ADR-005 Offline support & sync](ADR-005-offline-sync.md)
- [ADR-006 Reminders & notifications](ADR-006-reminders.md)
