# NutriQ REST API Contract — v1 (source of truth)

This document is the binding contract between the Go backend (`backend/`) and the Expo app (`mobile/`).
`backend/docs/api/openapi.yaml` must be generated/hand-written to match it exactly. Any change here must be
reflected in both codebases.

Base path: `/api/v1`. JSON only (`Content-Type: application/json`), UTF-8. All field names are `snake_case`.
Timestamps are RFC 3339 UTC (`2026-12-10T17:42:16Z`). Calendar dates are `YYYY-MM-DD` and are interpreted in the
user's profile timezone (IANA name, e.g. `Africa/Lagos`). Clock times are `HH:MM` 24h local time.
Masses are grams, energy is kcal, volume is ml, body weight is kg, height is cm. The **client** converts to imperial for display.

## Conventions

### Envelopes
Success: `{ "data": <payload> }` (HTTP 200/201). `204` has no body.
Paginated: `{ "data": { "items": [...], "next_cursor": "opaque-or-null" } }`.
Error (any 4xx/5xx):
```json
{ "error": { "code": "VALIDATION_FAILED", "message": "Human-safe message", "details": { "field": "reason" }, "request_id": "uuid" } }
```
Error codes (stable, the app maps them to UX): `VALIDATION_FAILED`(400/422), `UNAUTHENTICATED`(401),
`TOKEN_EXPIRED`(401), `INVALID_CREDENTIALS`(401), `EMAIL_NOT_VERIFIED`(403), `FORBIDDEN`(403), `NOT_FOUND`(404),
`CONFLICT`(409), `EMAIL_TAKEN`(409), `PLAN_NOT_READY`(409), `PLAN_NEEDS_REVALIDATION`(409), `RATE_LIMITED`(429),
`AI_NOT_CONFIGURED`(503), `AI_UNAVAILABLE`(502), `AI_OUTPUT_INVALID`(502), `INTERNAL`(500).
Raw errors / stack traces are never returned. Every response carries header `X-Request-ID`.

### Auth
`Authorization: Bearer <access_token>` on every endpoint except those marked **public**.
Access token: JWT HS256, 15 min, claims `sub` (user id), `sid` (session/family id), `exp`, `iat`, `typ:"access"`.
Refresh token: opaque random 256-bit string, 30 days, stored hashed (SHA-256), **rotated on every refresh**;
re-use of a rotated token revokes the whole family (session) → `401 UNAUTHENTICATED`.

### Idempotency / offline
Mutations that can be queued offline accept `client_id` (UUID v4 generated on device). Re-sending the same
`client_id` returns the original result (200) instead of creating a duplicate. They also accept `occurred_at`
(device time of the action). Conflict policy: see `docs/architecture/ADR-005-offline-sync.md`.

### Rate limits
Redis-backed fixed window per IP + per user. Auth endpoints: 10/min/IP. Assistant messages and plan generation:
20/hour/user. Default: 120/min/user. Exceeding → `429 RATE_LIMITED` with `Retry-After`.

---

## Shared schemas

```ts
type UnitSystem = "metric" | "imperial";
type Gender = "female" | "male" | "other" | "prefer_not_to_say";
type Goal = "lose_weight" | "gain_weight" | "maintain_weight" | "build_muscle" | "improve_nutrition" | "healthier_habits";
type DietType = "omnivore" | "vegetarian" | "vegan" | "pescatarian" | "flexitarian" | "other";
type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";
type WorkRoutine = "office_day" | "remote" | "shift_work" | "physical_labour" | "student" | "not_working";
type MealSlot = "breakfast" | "morning_snack" | "lunch" | "afternoon_snack" | "dinner" | "custom";
type BudgetPeriod = "daily" | "weekly";
type VerificationStatus = "verified" | "unverified" | "pending_review";

interface User { id: string; email: string; email_verified: boolean; first_name: string; onboarding_completed: boolean; created_at: string; }
interface AuthTokens { access_token: string; refresh_token: string; access_expires_at: string; refresh_expires_at: string; }
interface AuthResponse { user: User; tokens: AuthTokens; }

interface Macros { calories: number; protein_g: number; carbs_g: number; fat_g: number; }   // numbers rounded to 1 dp

interface MealSlotConfig { slot: MealSlot; label: string; time: string /*HH:MM*/; enabled: boolean; }

interface Profile {
  first_name: string; date_of_birth: string | null; gender: Gender | null; country_code: string /*ISO-3166 alpha-2*/;
  height_cm: number | null; weight_kg: number | null; target_weight_kg: number | null; unit_system: UnitSystem;
  goal: Goal | null; diet_type: DietType | null; diet_type_other: string | null;
  activity_level: ActivityLevel | null; exercise_days_per_week: number | null /*0-7*/;
  wake_time: string | null; sleep_time: string | null; work_routine: WorkRoutine | null;
  meal_frequency: 3 | 4 | 5 | null; meal_slots: MealSlotConfig[];      // meal_frequency null => custom slots
  budget_amount: number | null; budget_period: BudgetPeriod | null; currency: string /*ISO-4217, e.g. NGN*/;
  timezone: string; language: string /*BCP-47, e.g. en-NG*/; theme: "system" | "light" | "dark";
  hydration_target_ml: number | null; updated_at: string;
}

interface Preferences {
  favourite_food_ids: string[]; disliked_food_ids: string[];
  excluded_ingredients: string[];   // free-text lowercase tokens, e.g. "beans", "pork"
  allergies: string[];              // canonical allergen codes: "peanut","tree_nut","egg","milk","fish","shellfish","soy","wheat_gluten","sesame", or free text
  intolerances: string[];           // e.g. "lactose","gluten"
  preferred_cuisines: string[];     // e.g. "nigerian","west_african","continental","asian"
  updated_at: string;
}

interface NutritionTargets extends Macros {
  water_ml: number; method: string; // e.g. "mifflin_st_jeor"
  notes: string[];                  // human-readable caveats (never presented as medical prescription)
}

interface Food {
  id: string; name: string; local_names: string[]; category: string; country_code: string | null;
  image_url: string | null; description: string; ingredients: string[];
  serving_size_g: number; serving_description: string;           // e.g. 150, "1 cup cooked"
  per_100g: Macros & { fiber_g: number | null };
  per_serving: Macros;                                           // derived server-side
  diet_tags: DietType[];                                         // diets it is compatible with
  allergens: string[];
  price_estimate: { amount: number; currency: string; per_g: number } | null;   // price for `per_g` grams
  source: { name: string; reference: string | null; verification_status: VerificationStatus };
}
interface FoodCategory { slug: string; name: string; count: number; }

interface MealItem { id: string; food_id: string; food_name: string; grams: number; household_measure: string | null; macros: Macros; price_estimate: number | null; verification_status: VerificationStatus; }
interface Meal {
  id: string; plan_id: string; date: string; slot: MealSlot; custom_label: string | null; scheduled_time: string;
  name: string; description: string; image_url: string | null; instructions: string[]; prep_minutes: number | null;
  items: MealItem[]; totals: Macros; estimated_cost: number | null; currency: string;
  status: "planned" | "completed" | "skipped"; completed_at: string | null;
  review_status: "pending" | "accepted" | "rejected";           // only meaningful while plan is draft
  recommendation_reason: string | null; is_favourite: boolean; updated_at: string;
}
interface PlanValidation { valid: boolean; checked_at: string; issues: { severity: "error" | "warning"; code: string; message: string; meal_id: string | null; date: string | null }[]; }
interface MealPlanSummary { id: string; title: string; status: "draft" | "active" | "archived" | "needs_revalidation"; period: "daily" | "weekly" | "monthly";
  start_date: string; end_date: string; source: "ai" | "engine"; created_at: string; activated_at: string | null; }
interface MealPlan extends MealPlanSummary { targets: NutritionTargets; validation: PlanValidation | null; days: { date: string; totals: Macros; meals: Meal[] }[]; }
```

`source: "engine"` means the plan was produced by the deterministic rule-based meal planning engine (used when
the AI provider is not configured or the user requests regeneration without AI). The app must label it as such.

---

## Endpoints

### Health (public)
- `GET /healthz` → `200 {"status":"ok"}`; `GET /readyz` → checks Postgres + Redis.
- `GET /api/docs` → Swagger UI; `GET /api/docs/openapi.yaml`.

### Auth
| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/auth/signup` **public** | `{email, password, first_name}` (password ≥ 8 chars, ≥1 letter & ≥1 digit) | `201 AuthResponse` (email_verified=false; a 6-digit code is emailed) |
| POST | `/auth/login` **public** | `{email, password}` | `200 AuthResponse` |
| POST | `/auth/refresh` **public** | `{refresh_token}` | `200 AuthTokens` |
| POST | `/auth/logout` | `{refresh_token}` | `204` (revokes that session) |
| POST | `/auth/verify-email` | `{code}` | `200 User` |
| POST | `/auth/resend-verification` | – | `204` |
| POST | `/auth/forgot-password` **public** | `{email}` | `202` always (no user enumeration) |
| POST | `/auth/reset-password` **public** | `{email, code, new_password}` | `204`; revokes all sessions |
| POST | `/auth/oauth/{provider}` **public** | reserved for google/apple | `501` |

Verification and reset codes: 6 digits, 15 min expiry, max 5 attempts, stored hashed. Delivery is via the
`Mailer` interface: `smtp` implementation (prod) or `log` implementation (dev — prints the code to the server log,
clearly labelled `DEV MAILER`). Selected by `MAIL_DRIVER`.

Unverified users may call `/me`, `/auth/*`, `/onboarding*`, `/profile`, `/preferences`, `/foods*`; other
endpoints return `403 EMAIL_NOT_VERIFIED`.

### Account
- `GET /me` → `User`
- `DELETE /me` body `{password}` → `204` hard-deletes user and all owned rows (cascade).
- `GET /me/export` → `200 { user, profile, preferences, meal_plans, hydration_entries, weight_entries, conversations, exported_at }` (NDPA data portability).

### Onboarding
- `GET /onboarding` → `{ current_step: number /*1-9*/, data: object /*client draft, opaque to server except validation on complete*/, completed: boolean, updated_at }`
- `PUT /onboarding` body `{current_step, data}` → same shape (persists progress for resume).
- `POST /onboarding/complete` body = full `OnboardingSubmission`:
  ```ts
  interface OnboardingSubmission {
    profile: Omit<Profile, "updated_at" | "hydration_target_ml" | "language" | "theme"> & { hydration_target_ml?: number | null };
    preferences: Omit<Preferences, "updated_at">;
  }
  ```
  Validates everything (422 with per-field `details`), writes profile + preferences, computes targets,
  marks `onboarding_completed=true`. → `200 { user: User, profile: Profile, preferences: Preferences, targets: NutritionTargets }`.
  Does **not** generate a plan; plan generation requires the explicit confirmation call below.

### Profile & preferences
- `GET /profile` → `Profile`; `PATCH /profile` (any subset of Profile writable fields) → `Profile`
- `GET /preferences` → `Preferences`; `PUT /preferences` (full object minus updated_at) → `{ preferences: Preferences, plans_flagged: string[] }`
  If `allergies`, `intolerances`, `excluded_ingredients` change, or `PATCH /profile` changes `diet_type`, every
  `active`/`draft` plan becomes `needs_revalidation` (ids returned in `plans_flagged`; profile PATCH returns them in header `X-Plans-Flagged`).
- `GET /nutrition/targets` → `NutritionTargets`

### Foods (catalogue)
- `GET /foods?q=&category=&diet=&country=&exclude_allergens=egg,peanut&ids=uuid,uuid&limit=20&cursor=` → paginated `Food[]` (q matches name + local_names, trigram/ILIKE)
- `GET /foods/categories` → `FoodCategory[]`
- `GET /foods/{id}` → `Food`

### Meal plans
- `GET /meal-plans?status=draft|active|archived|needs_revalidation` → `MealPlanSummary[]`
- `GET /meal-plans/active` → `MealPlan` or `404 NOT_FOUND`
- `GET /meal-plans/{id}` → `MealPlan`
- `POST /meal-plans/generate` body `{ period: "daily"|"weekly"|"monthly", start_date, notes?: string, use_ai?: boolean /*default true*/, confirmed: true }`
  → `201 MealPlan` (status `draft`, all meals `review_status: "pending"`). `confirmed` must be `true` (explicit user consent),
  otherwise 422. If `use_ai` and AI not configured → `503 AI_NOT_CONFIGURED` (client may retry with `use_ai:false` after telling the user).
  Monthly plans are generated as a repeating 7-day rotation expanded to the month (documented in response title).
- `POST /meal-plans/{id}/meals/{meal_id}/review` body `{decision: "accept"|"reject"}` → `Meal`
- `POST /meal-plans/{id}/meals/{meal_id}/replace` body `{reason?: string, use_ai?: boolean}` → `Meal` (new meal, same slot/date/time, totals as close as possible to the replaced meal's slot target; no other meal is touched). Works on draft and active plans.
- `POST /meal-plans/{id}/validate` → `PlanValidation`
- `POST /meal-plans/{id}/activate` → `MealPlan` (requires every meal `accepted` and validation `valid`; else `409 PLAN_NOT_READY` with details). Archives the previously active plan; reschedules from today.
- `POST /meal-plans/{id}/revalidate` → `MealPlan` (for `needs_revalidation`: re-runs validation against current restrictions; if valid → previous status restored; else stays flagged with issues)
- `DELETE /meal-plans/{id}` → `204` (draft/archived only)

Validation issue codes: errors `RESTRICTION_VIOLATION`, `CALORIES_OUT_OF_RANGE` (daily total outside ±15 % of target),
`EMPTY_MEAL`, `EMPTY_PLAN`, `UNKNOWN_FOOD`; warnings `LOW_PROTEIN` (< 80 % of target), `OVER_BUDGET`, `DISLIKED_FOOD`,
`REPETITIVE`, `UNVERIFIED_NUTRITION`. A plan is `valid` when it has no errors. Generation requires a complete profile
(422 with `details.profile` otherwise).

### Meals (instances of the active plan)
- `GET /meals?from=YYYY-MM-DD&to=YYYY-MM-DD` → `Meal[]` from the active plan (max 62 days). Used by home, calendar, reminders, offline cache.
- `GET /meals/{id}` → `Meal`
- `PATCH /meals/{id}` body `{scheduled_time?, is_favourite?}` → `Meal`
- `POST /meals/{id}/complete` body `{client_id, occurred_at}` → `Meal`
- `POST /meals/{id}/skip` body `{client_id, occurred_at}` → `Meal`
- `POST /meals/{id}/reset` body `{client_id, occurred_at}` → `Meal` (back to planned)
- `GET /meals/{id}/items/{item_id}/substitutes?limit=8` → `Substitute[]`
  ```ts
  interface Substitute { food: Food; grams: number; macros: Macros; price_estimate: number | null; match_basis: "calories" | "protein"; delta: Macros; }
  ```
  Candidates respect diet, allergies, intolerances, exclusions, dislikes. Portion `grams` is calculated so the
  substitute matches the original item's calories (or protein, when the original item supplies ≥ 40 % of the
  meal's protein), clamped to sane portion bounds (20 g–600 g).
- `POST /meals/{id}/items/{item_id}/substitute` body `{food_id}` → `Meal` (recalculated totals & cost)
- `GET /meals/favourites` → `Meal[]` (distinct by name, most recent)

### Schedule
- `GET /schedule` → `{ slots: MealSlotConfig[] }`
- `PUT /schedule` body `{ slots: MealSlotConfig[] }` → `{ slots, meals_updated: number }` — updates profile slots and the `scheduled_time` of **future, planned** meals of the active plan with matching slot.

### Reminder settings & devices
```ts
interface ReminderSettings {
  meal_reminders_enabled: boolean; slot_enabled: Record<MealSlot, boolean>; lead_minutes: number /*0-60*/;
  missed_meal_enabled: boolean; missed_meal_delay_minutes: number /*15-180*/; snooze_minutes: number /*5-60*/;
  quiet_hours: { enabled: boolean; start: string; end: string };
  hydration_reminders_enabled: boolean; hydration_interval_minutes: number /*30-240*/; hydration_window: { start: string; end: string };
  voice: { enabled: boolean; rate: number /*0.5-2.0*/; pitch: number /*0.5-2.0*/; language: string };
  updated_at: string;
}
```
- `GET /reminders/settings` → `ReminderSettings`; `PUT /reminders/settings` → `ReminderSettings`
- `POST /devices` body `{ push_token, platform: "ios"|"android", timezone }` → `204` (upsert). `DELETE /devices/{push_token}` → `204`.
Meal and hydration reminders are scheduled **locally on device** from `/meals` + settings. The worker sends remote
pushes only for server-side events (plan flagged for revalidation, AI plan ready, missed-meal if device opted-in via token).

### Hydration
```ts
interface HydrationEntry { id: string; client_id: string; amount_ml: number; logged_at: string; }
interface HydrationDay { date: string; target_ml: number; total_ml: number; entries: HydrationEntry[]; }
```
- `GET /hydration/day?date=YYYY-MM-DD` → `HydrationDay`
- `POST /hydration/entries` body `{client_id, amount_ml /*10-3000*/, logged_at}` → `201 HydrationEntry` (or `200` on idempotent replay)
- `DELETE /hydration/entries/{id}` → `204`
- `GET /hydration/history?from&to` → `{ date, total_ml, target_ml }[]`
- `GET /hydration/recommendation` → `{ recommended_ml: number, rationale: string[], disclaimer: string }`
- `PUT /hydration/target` body `{target_ml /*500-6000*/}` → `{ target_ml }`

### Progress
```ts
interface WeightEntry { id: string; weight_kg: number; recorded_at: string; note: string | null; }
interface ProgressDay { date: string; meals_planned: number; meals_completed: number; meals_skipped: number; consumed: Macros; water_ml: number; water_target_ml: number; }
interface ProgressSummary { period: "week" | "month"; from: string; to: string;
  weight: { start_kg: number | null; current_kg: number | null; target_kg: number | null; change_kg: number | null };
  adherence: { planned: number; completed: number; skipped: number; rate: number /*0-1*/ };
  hydration: { average_ml: number; days_target_met: number };
  averages: Macros; days: ProgressDay[]; }
```
- `POST /progress/weights` body `{client_id, weight_kg, recorded_at, note?}` → `201 WeightEntry`
- `GET /progress/weights?from&to` → `WeightEntry[]`; `DELETE /progress/weights/{id}` → `204`
- `GET /progress/summary?period=week|month&end=YYYY-MM-DD` → `ProgressSummary`
- `POST /progress/insights` body `{period}` → `{ summary: string, observations: string[], disclaimer: string, generated_at }` (AI; 503 if not configured). Must not claim causation.

### Dashboard
- `GET /dashboard?date=YYYY-MM-DD` →
```ts
interface Dashboard { date: string; first_name: string; goal: Goal | null; targets: NutritionTargets; consumed: Macros;
  next_meal: Meal | null; meals: Meal[]; hydration: { target_ml: number; total_ml: number };
  completion: { completed: number; total: number };
  week: { adherence_rate: number; days: { date: string; completed: number; planned: number }[] };
  active_plan: MealPlanSummary | null;
  flagged_plan: MealPlanSummary | null; /* the active plan, suspended (needs_revalidation) after a restriction change */ }
```
`consumed` = sum of totals of meals completed on `date`.

### AI assistant
```ts
interface Conversation { id: string; title: string; created_at: string; updated_at: string; last_message_preview: string | null; }
interface ChatMessage { id: string; conversation_id: string; role: "user" | "assistant"; content: string; status: "complete" | "error";
  created_at: string; attachments: { meal_plan_id?: string; meal_ids?: string[]; food_ids?: string[] } | null; }
```
- `GET /assistant/status` → `{ configured: boolean, model: string | null }`
- `GET /assistant/suggestions` → `string[]` (personalised starter questions; no AI call)
- `GET /assistant/conversations` → `Conversation[]`; `POST /assistant/conversations` body `{title?}` → `201 Conversation`
- `DELETE /assistant/conversations/{id}` → `204`
- `GET /assistant/conversations/{id}/messages?before=&limit=50` → `ChatMessage[]` (chronological)
- `POST /assistant/conversations/{id}/messages` body `{client_id, content /*1-2000 chars*/}`
  - With `Accept: text/event-stream` → SSE stream:
    - `event: user_message` `data: ChatMessage` (persisted user message)
    - `event: tool` `data: {"name":"search_food_database","status":"running"|"done"}`
    - `event: delta` `data: {"text":"..."}` (append to the in-progress assistant message)
    - `event: proposal` `data: {"meal_plan_id":"..."}` (a draft plan was created via generate_meal_plan; user must review)
    - `event: done` `data: ChatMessage` (final persisted assistant message)
    - `event: error` `data: {"code":"AI_UNAVAILABLE","message":"..."}`
  - Otherwise → `201 { user_message: ChatMessage, assistant_message: ChatMessage }`.
  - Retry: re-POST with the same `client_id` → server reuses the stored user message and regenerates the assistant reply if the previous one errored.
  - AI not configured → `503 AI_NOT_CONFIGURED` (before persisting anything).

AI tools (backend-only, see ADR-003): `get_user_profile`, `get_dietary_preferences`, `search_food_database`,
`get_food_nutrition`, `exclude_food`, `replace_meal`, `calculate_nutrition`, `generate_meal_plan`,
`validate_meal_plan`, `update_meal_schedule`. Mutating tools (`exclude_food`, `replace_meal`, `generate_meal_plan`,
`update_meal_schedule`) call the same authenticated service layer as the REST handlers, scoped to the
conversation's user; `generate_meal_plan`/`replace_meal` only ever create **draft** artefacts or replace a meal
in a draft plan — activation always requires the user's explicit `/activate` call.

### Subscription
- `GET /subscription` → `{ tier: "free" | "premium", status: "active" | "expired", renews_at: string | null, provider: null | "app_store" | "play_store" }`
  (Billing provider integration is out of scope for v1; every user has a `free` row. No fake purchases.)
