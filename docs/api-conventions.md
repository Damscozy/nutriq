# API conventions

The binding, route-by-route contract is [`packages/api-contracts/contract.md`](../packages/api-contracts/contract.md). The OpenAPI document next to it is served by the API at `/api/docs` (Swagger UI), except in production. This page sums up the rules every endpoint follows.

## Versioning and paths

- All business endpoints live under **`/api/v1`**. `GET /api/v1` returns `{ "data": { "name", "version": "v1", "docs" } }` (no `docs` in production).
- Operational endpoints sit outside the version prefix:
  - `GET /health` (liveness, alias `/healthz`) never touches dependencies.
  - `GET /ready` (readiness, alias `/readyz`) pings PostgreSQL and Redis. It returns `503` when either is down.
- Breaking changes need `/api/v2`. Additive changes (new optional fields, new endpoints) stay in v1. Clients must ignore unknown fields.
- Resources are plural nouns (`/meal-plans/{id}`). Kebab-case paths, `snake_case` JSON fields and query parameters.
- Actions that aren't plain CRUD are sub-resources with a verb (`POST /meal-plans/{id}/activate`, `POST /meals/{id}/complete`).

## Requests

- JSON only, UTF-8, `Content-Type: application/json`. Bodies are capped at 1 MB.
- Decoding is strict: unknown fields and trailing data return `400 VALIDATION_FAILED`.
- Units are metric (grams, kcal, ml, kg, cm). The client converts for display.
- Timestamps are RFC 3339 UTC. Calendar dates are `YYYY-MM-DD` in the user's profile timezone. Clock times are `HH:MM`.
- Offline-capable mutations take a client-generated `client_id` (UUID). Replays return the stored result: `200` instead of `201`.

## Responses

| Case | Status | Body |
|---|---|---|
| Read / update | `200` | `{ "data": … }` |
| Create | `201` | `{ "data": … }` |
| No content (delete, register device) | `204` | empty |
| List with paging | `200` | `{ "data": { "items": [ … ], "next_cursor": "opaque" \| null } }` |
| Error | `4xx` / `5xx` | `{ "error": { "code", "message", "details", "request_id" } }` |

- **Pagination** is cursor-based. Pass `?limit=` (endpoint-specific maximum) and `?cursor=` from the previous `next_cursor`. Cursors are opaque; never build them by hand.
- **Errors** use stable codes the app maps to messages, for example `VALIDATION_FAILED`, `UNAUTHENTICATED`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED` and `AI_NOT_CONFIGURED` (the full list is in the contract).
  - `message` is safe to show to users.
  - `details` maps field names to reasons for validation errors.
  - Stack traces and internal errors are never returned. They are logged with the `request_id`.
- **Status codes:**
  - `400` malformed request, `422` well-formed but invalid
  - `401` missing or expired token, `403` not allowed (e.g. email not verified)
  - `404` not found **or not yours**: other users' records are indistinguishable from missing ones
  - `409` state conflict, `429` rate limited (with `Retry-After`)
  - `502`/`503` for an upstream AI failure or a missing configuration

## Headers

- `X-Request-ID`: echoed if the client sends a UUID, otherwise generated. Returned on every response and attached to every log line.
- `Authorization: Bearer <jwt>` on everything except the public auth routes.
- `Retry-After` on `429`. `X-Plans-Flagged` on profile and preference updates that invalidate an active plan.
- Security headers are set globally: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Cache-Control: no-store` on API responses.
- CORS applies only to origins listed in `CORS_ALLOWED_ORIGINS`. Credentials are never allowed. Native apps send no `Origin` and are unaffected.

## Validation

- Handlers use `httpx.Decode` (strict JSON) and `httpx.NewValidator()`, which collects every field error before responding. Rules live in the module's service or model, not in the handler.
- Free text is trimmed and length-capped (`httpx.CleanText`).

## Adding an endpoint

1. Describe it in `contract.md`, then `openapi.yaml` and `src/index.ts` in `packages/api-contracts`.
2. Add SQL to `services/api/internal/database/queries/*.sql` and run `make -C services/api sqlc`.
3. Implement the service method and handler in its module, register the route in the module's `Routes`, and write an integration test in `internal/app`.
4. Add the endpoint function to `apps/mobile/src/services/api/endpoints.ts`, then to the feature's repository
   and use cases, and add a query in its `presentation/queries.ts`.
5. Run `make contracts lint test`.
