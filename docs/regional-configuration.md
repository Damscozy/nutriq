# Regional configuration

Admin-managed configuration for countries and currencies (Phase 11). Code: `services/api/internal/regions`.

## Tables (migration 00006)
- `currencies(code, name, symbol, minor_unit, enabled)`.
- `regions(country_code, name, default_currency, default_language, supported_languages, default_timezone,
  measurement_system, date_format, first_day_of_week, status, food_coverage, sort_order, updated_by)`.
- `region_audit_log(entity, entity_key, actor_user_id, changes, created_at)`: every admin change with from/to values.
- `profiles.volume_unit`, `profiles.date_format`.

## Status
- `active`: fully supported.
- `beta`: selectable; the app shows that local food coverage is limited.
- `disabled`: hidden from `GET /regions` and rejected when a user picks it. Users who already chose it keep it
  (their profile is never rewritten). At least one region must stay `active` (409 otherwise).

A currency can be disabled only when no selectable region uses it as its default (409 otherwise). Stored amounts in
that currency are untouched.

## Endpoints
- `GET /api/v1/regions`: users (allowed before email verification, for onboarding).
- `GET /api/v1/admin/regions`, `PATCH /api/v1/admin/regions/{code}`, `PATCH /api/v1/admin/currencies/{code}`,
  `GET /api/v1/admin/{regions|currencies}/{code}/audit`: role `admin` only, checked in the database on each request.
  Grant with `go run ./cmd/admin grant-role`.

Validation on `PATCH /admin/regions/{code}`: IANA timezone, language tags like `en-NG`, default language must be in
`supported_languages`, default currency must be enabled, enums for status, coverage, units and date format.

## Profiles
`profiles.Service` checks a newly chosen `country_code` and `currency` against these tables (422 with
`country_code` / `currency` details). Unchanged values are not re-checked.

## Adding a country
1. Add its currency row if missing (migration).
2. Add the region row as `beta` with `food_coverage = 'none'` (migration).
3. Import reviewed local foods through the catalogue import, then raise `food_coverage` in the admin API.
4. Move to `active` once the catalogue and any regional guidance are reviewed.
