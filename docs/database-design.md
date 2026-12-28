# Database design

PostgreSQL 16, reached through **pgx v5** (connection pool) and **sqlc** (type-safe queries). Migrations are **goose** SQL files embedded in the Go binaries.

## Where things live

| Path (under `services/api/`) | Purpose |
|---|---|
| `migrations/NNNNN_name.sql` | Schema migrations (`-- +goose Up` / `-- +goose Down`), embedded via `migrations/embed.go` |
| `internal/database/queries/*.sql` | Every SQL statement the app runs, one file per area, annotated for sqlc |
| `internal/database/db/` | sqlc-generated Go (never edit by hand; `make -C services/api sqlc`) |
| `internal/database/database.go` | Pool setup, migration runner (up, down, version), transaction helper |
| `sqlc.yaml` | Generator config: pgx/v5, `uuid.UUID`, pointer types for NULLs, empty slices |

Handlers never touch the database. Services call sqlc queries, and multi-statement changes run in `TxRunner.InTx` so they commit or roll back together.

## Conventions

- **Names:** `snake_case`. Tables are plural nouns (`meal_plans`, `hydration_entries`). Foreign keys are `<singular>_id` (`user_id`, `plan_id`). Indexes are `<table>_<columns>_idx`.
- **Primary keys:** `uuid DEFAULT gen_random_uuid()`. UUIDs are safe to expose in URLs, don't leak row counts, and let clients create IDs offline. One-to-one tables (`profiles`, `preferences`, `onboarding_progress`, `reminder_settings`) use `user_id` as their primary key.
- **Timestamps:** `timestamptz` only, stored in UTC.
  - Most tables have `created_at timestamptz NOT NULL DEFAULT now()`, and mutable ones also have `updated_at`, which the service layer sets in each `UPDATE`.
  - Domain times have their own columns: `completed_at`, `status_changed_at`, `activated_at`, `revoked_at`.
  - Calendar dates are `date` and clock times are `time`, interpreted in the profile timezone.
- **Ownership:** every user-owned row has `user_id … REFERENCES users (id) ON DELETE CASCADE`, so deleting an account removes all of its data (NDPA). Every query on user data filters by `user_id`, so a foreign row reads as "not found".
- **Enumerations:** `text` columns with `CHECK (… IN (…))` instead of Postgres enum types. Adding a value is a simple migration.
- **Numbers:** `numeric(p, s)` for measured values and money (`weight_kg numeric(5,1)`, `budget_amount numeric(12,2)`). Never `float` for money.
- **Flexible data:** `jsonb` only for documents read and written whole: onboarding drafts, meal slot lists, plan targets and validation results, reminder settings. Anything filtered or joined on is a real column.
- **Idempotency:** offline-capable writes carry a client-generated `client_id` with `UNIQUE (user_id, client_id)` (or a composite primary key), and inserts use `ON CONFLICT DO NOTHING`.
- **Search:** `food_search.document` (tsvector, `simple` config over unaccented names, alternative names, cuisine, category and ingredients) with a GIN index, plus `pg_trgm` on `foods.name` for spelling variants. `citext` for case-insensitive email.
- **Secrets:** refresh tokens, verification codes and password-reset tokens are stored as SHA-256 hashes, and passwords as bcrypt hashes. No plaintext secrets in the database.

## Current schema (38 tables)

| Area | Tables |
|---|---|
| Accounts and auth | `users` (`full_name`, `status`, `email_verified_at`), `user_auth_identities` (Google `sub` → user), `user_consents` (Terms/Privacy version accepted, with source), `refresh_tokens` (rotation families), `auth_codes` (email verification), `password_reset_tokens` (hashed, single use) |
| Profile | `onboarding_progress` (resume step, completed steps, draft), `profiles` (1:1 facts, see below), `user_dietary_restrictions`, `user_allergies`, `user_food_preferences`, `profile_change_log`, `preferences` (favourite/disliked foods, excluded ingredients) |
| Catalogue (Phase 3) | `foods` (core record plus summary columns), `food_categories` (tree via `parent_slug`), `food_translations`, `food_preparation_methods`, `food_data_sources`, `nutrients` (nutrient definitions), `food_nutrients`, `food_serving_sizes`, `food_ingredients`, `food_allergens`, `food_dietary_attributes`, `food_images`, `food_search` (tsvector document), `food_audit_log`, `user_food_searches` (recent searches), `food_popularity` (people per food in 90 days, recounted by a job every 6 hours), `user_favourite_foods`, `food_import_jobs`, `food_import_errors` |
| Planning | `meal_plans`, `meals`, `meal_items`, `meal_actions` (idempotent complete/skip log) |
| Daily life | `hydration_entries`, `body_measurements` (weight/height snapshots from logs, onboarding and profile edits), `reminder_settings`, `devices` (push tokens) |
| Messages from the dashboard | `message_preferences` (what a person agreed to), `messages`, `message_deliveries` (one row per phone or email, with its result) |
| Assistant | `conversations`, `chat_messages` |
| Billing | `subscriptions` |

### Profile data (Phase 2)

- **One row per user in `profiles`** holds single-valued facts: personal details (`biological_sex`, `country_code`, `region`, `language`, `weight_unit`, `height_unit`), current measurements, goals, activity, meal routine (`meal_frequency`, `meal_slots`, `meal_preferences`, wake/sleep, `timezone`), budget (`budget_period`, `budget_min_amount`..`budget_amount`, `currency`) and settings. Measurements are always stored as kg and cm; units are only a display choice. The brief's separate goal/activity/routine/budget tables were folded into this row because each is strictly 1:1 with the user; lists get their own tables.
- **Allergies and dietary restrictions are separate tables** and are never mixed. `user_allergies` has a structured `allergen` code (or `custom` + `custom_name`), `severity` and `notes`. `profiles.allergy_status` is `unknown` until the user answers, `none_known`, or `has_allergies`; an empty allergy list never means "allergy-free". Meal plan generation refuses to run while the status is `unknown`, and the plan engine enforces allergies as hard exclusions in code, not through AI prompts.
- `user_dietary_restrictions.restriction` is a code (`vegetarian`, `vegan`, `pescatarian`, `halal`, `gluten_free`, `dairy_free`, `low_sodium`, `other` + details). The engine enforces the diet, halal, gluten-free and dairy-free ones; `low_sodium` and `other` are recorded and shared with the assistant but not checked automatically.
- Changing restrictions or allergies flags active plans `needs_revalidation`.
- `profile_change_log` records which section and field names changed and from where (onboarding, profile, assistant). It never stores the values.

### Food catalogue (Phase 3, see ADR-007)

- **Child tables are the source of truth.** `food_nutrients` has one row per food and nutrient, stored per 100 g (or 100 ml), with `source_id`, `source_reference`, `basis` (`measured`, `label`, `calculated`, `estimated`), `verification_status` and `reviewed_at`. A CHECK forbids `estimated` + `verified`. A missing nutrient has no row; it is never stored as zero.
- **Nutrients are rows, not columns.** Adding a nutrient is an INSERT into `nutrients` (code, unit, FDC nutrient id), not a schema change.
- **Servings are per food.** `food_serving_sizes` holds the label, quantity, unit and gram weight of each household measure, with its own source and verification. At most one default per food (partial unique index). There is no universal cup, piece or plate weight.
- **Summary columns on `foods`** (`kcal_100g`, macros, `allergens`, `diet_tags`, `ingredients`, `serving_size_g`, `image_url`, `verification_status`, `source_name`, `has_core_nutrition`) are recomputed by `RefreshFoodSummary` in the same transaction as every catalogue write. The meal planner and assistant read these columns; the API detail endpoints read the child tables.
- `foods.status` is `active` or `archived`. Archived foods disappear from search and planning, but existing meal items keep their foreign keys.
- `food_audit_log` records every admin write (actor, action, changed fields). `users.role` is `user`, `admin` or `nutrition_data_manager`.
- `user_food_searches` keeps each user's 20 latest normalised queries (primary key `user_id, normalised`).
- Migration 00004 adds: value statuses `verified | estimated | unverified | rejected` (food level adds `incomplete`); food types `ingredient | prepared_food | recipe | beverage`; `foods.region` and `foods.allergen_status` (`complete | derived | incomplete`); eight more nutrients; quantity, unit and preparation notes on `food_ingredients`; notes on `food_allergens`; licence, attribution and access date on `food_data_sources`; `image_type` and source on `food_images`; `food_translations`; `user_favourite_foods` (primary key `user_id, food_id`); `food_import_jobs` and `food_import_errors` for background imports. SQL functions `food_category_tree(slug)` and `food_category_root(slug)` walk the category tree.

## Connection management

- `database.Connect` parses `DATABASE_URL`, defaults to 20 connections and a 5-minute idle timeout, and pings before returning. Startup fails fast if the database is unreachable.
- Override per deployment in the URL: `?pool_max_conns=40&pool_max_conn_idle_time=2m`. Use `sslmode=verify-full` in production.
- Size the pool against Postgres `max_connections` divided by the number of API and worker instances.
- `/ready` pings the pool, so load balancers stop routing to an instance that lost its database.

## Migrations

```bash
make migrate            # apply pending migrations (also runs on API start when AUTO_MIGRATE=true)
make migrate-down       # roll back the most recent migration
make migrate-version    # print the current schema version
```

In containers: `/usr/local/bin/migrate up|down|version`.

Rules:

1. **Never edit a migration that has run anywhere shared.** Add a new numbered file.
2. Every migration has a working `Down` section. Test it locally with `make migrate-down && make migrate`.
3. Keep migrations backwards compatible with the running code:
   - Add a nullable column (or one with a default), deploy, backfill, then add constraints.
   - Drop a column only after no deployed code reads it.
4. Create large indexes with `CREATE INDEX CONCURRENTLY` in their own migration, marked `-- +goose NO TRANSACTION`.
5. After a schema change, update `queries/*.sql`, run `make -C services/api sqlc`, and commit the generated code.

The schema is still a single `00001_init.sql` because nothing has shipped to production. From the first production release on, every change is a new migration.
