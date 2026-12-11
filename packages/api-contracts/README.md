# @nutriq/api-contracts

The single source of truth for the NutriQ REST API (v1).

| File | Purpose |
|---|---|
| `contract.md` | The binding contract in prose: envelopes, error codes, every route and shape. |
| `openapi.yaml` | OpenAPI 3 document. The API serves a synced copy at `/api/docs` (Swagger UI). |
| `src/index.ts` | TypeScript types used by the Expo app (`@/types/api` re-exports them). Types only, no runtime code. |

## Changing the contract

1. Edit `contract.md`, then `openapi.yaml` and `src/index.ts` to match.
2. Run `make contracts` from the repository root to copy the spec into `services/api/docs/api/`.
   A Go test fails if the copy drifts.
3. Update the Go handlers/DTOs and the mobile endpoint functions in the same pull request.
