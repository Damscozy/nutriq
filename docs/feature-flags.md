# Feature flags

Phase 11. Code: `services/api/internal/experiments` (flags and experiments share one package), mobile
`apps/mobile/src/features/experiments`.

## Model (`feature_flags`, migration 00007)
| Field | Meaning |
|---|---|
| `enabled` | Global kill switch. `false` = off for everyone, whatever else is set. |
| `environments` | `development | test | staging | production` (`APP_ENV`). Empty = all. |
| `countries` | Profile country codes. Empty = all. |
| `tiers` | Effective subscription tier now (`free | plus | premium`). Empty = all. |
| `rollout_percentage` | 0–100, applied to a stable hash bucket. |
| `allow_user_ids` / `deny_user_ids` | Explicit targeting (max 500 each). |

## Evaluation order
1. `enabled = false` → off.
2. User in `deny_user_ids` → off.
3. Environment not targeted → off.
4. User in `allow_user_ids` → on (skips country, tier and percentage).
5. Country or tier not targeted → off.
6. `Bucket("flag:" + key, user_id) < rollout_percentage × 100` → on.

`Bucket` is SHA-256 of the salt and user id, modulo 10 000. The same user always gets the same answer for the same
flag, and raising the percentage only ever adds users. Country and tier come from the database, never from the client.

## Using a flag
- App: `useFeatureFlag('key')` (off until the server answers and when offline with nothing cached).
- Server: `experiments.Service.IsEnabled(ctx, userID, key)`. Unknown flags are off.

## Admin
`GET|POST /admin/flags`, `PATCH /admin/flags/{key}`, `GET /admin/flags/{key}/audit`. Role `admin`. Every create and
update writes `flag_audit_log` with before/after. **Rollback** = `PATCH { "enabled": false }`, effective on the next
`GET /flags` (the app caches for 5 minutes).

There is no admin web dashboard yet (roadmap Phase 9); these endpoints are what it will call.
