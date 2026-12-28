# NutriQ REST API Contract — v1 (source of truth)

This document is the binding contract between the Go API (`services/api/`) and the Expo app (`apps/mobile/`).
`packages/api-contracts/openapi.yaml` must match it exactly. Any change here must be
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
`AI_NOT_CONFIGURED`(503), `AI_UNAVAILABLE`(502), `AI_OUTPUT_INVALID`(502), `PREMIUM_REQUIRED`(403), `FEATURE_DISABLED`(403),
`AI_LIMIT_REACHED`(429), `NOT_CONFIGURED`(503), `SERVICE_UNAVAILABLE`(503), `INTERNAL`(500).
Raw errors / stack traces are never returned. Every response carries header `X-Request-ID`.

### Auth
`Authorization: Bearer <access_token>` on every endpoint except those marked **public**.
Access token: JWT HS256, 15 min, claims `sub` (user id), `sid` (session/family id), `exp`, `iat`, `typ:"access"`.
Refresh token: opaque random 256-bit string, 30 days, stored hashed (SHA-256), **rotated on every refresh**;
re-use of a rotated token revokes the whole family (session) → `401 UNAUTHENTICATED`.
An access token works only while its session does: after a sign-out, a password change or reset, or a staff invite the
next request gets `401 UNAUTHENTICATED`, and an account that is not active gets `403 ACCOUNT_DISABLED`.

### Idempotency / offline
Mutations that can be queued offline accept `client_id` (UUID v4 generated on device). Re-sending the same
`client_id` returns the original result (200) instead of creating a duplicate. They also accept `occurred_at`
(device time of the action). Conflict policy: see `docs/adr/ADR-005-offline-sync.md`.

### Rate limits
Redis-backed fixed window per IP + per user. Auth endpoints: 10/min/IP. Assistant messages and plan generation:
20/hour/user. Default: 120/min/user. An IPv6 /64 counts as one IP.
Per account, whether or not it exists: sign-in 10 per 15 min from one IP and 50 per 15 min in total; reset
emails 5/hour; sign-up 20/hour. Per user: `verify-email` 10 per 15 min, `resend-verification` 5/hour, and password checks
(`change-password`, `DELETE /me`) 10 per 15 min. On Cloudflare, the Worker also stops about 1000/min/IP. Exceeding → `429 RATE_LIMITED` with `Retry-After`.

---

## Shared schemas

```ts
type BiologicalSex = "female" | "male" | "prefer_not_to_say";
type Goal = "lose_weight" | "gain_weight" | "maintain_weight" | "build_muscle" | "healthier_habits" /*general healthy eating*/ | "improve_nutrition" /*balanced nutrition*/;
type SecondaryGoal = "meal_consistency" | "more_fruit_veg" | "more_protein" | "hydration" | "less_processed" | "manage_spending" | "healthier_habits";
type DietType = "omnivore" | "vegetarian" | "vegan" | "pescatarian" | "flexitarian" | "other";   // catalogue diet tags on foods
type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";      // sedentary, lightly, moderately, very, extremely active
type WorkRoutine = "office_day" | "remote" | "shift_work" | "physical_labour" | "student" | "not_working";
type FoodCategoryPreference = "nigerian" | "african" | "continental" | "vegetarian" | "vegan" | "seafood" | "meat_poultry" | "dairy" | "fruits_vegetables" | "grains_cereals";
type RestrictionCode = "vegetarian" | "vegan" | "pescatarian" | "halal" | "gluten_free" | "dairy_free" | "low_sodium" | "other";
type AllergenCode = "peanut" | "tree_nut" | "milk" | "egg" | "fish" | "shellfish" | "soy" | "wheat" | "custom";
type AllergyStatus = "unknown" | "none_known" | "has_allergies";   // unknown = never answered; empty list ≠ allergy-free
type MealSlot = "breakfast" | "morning_snack" | "lunch" | "afternoon_snack" | "dinner" | "custom";
type BudgetPeriod = "daily" | "weekly" | "monthly";
type VerificationStatus = "verified" | "estimated" | "unverified" | "rejected";          // per value
type FoodVerificationStatus = VerificationStatus | "incomplete";                        // per food (core nutrition missing)

interface User { id: string; email: string; email_verified: boolean; email_verified_at: string | null; full_name: string;
  first_name: string /*derived*/; status: "active" | "suspended" | "deactivated"; has_password: boolean;
  onboarding_completed: boolean; created_at: string; }
interface AuthTokens { access_token: string; refresh_token: string; access_expires_at: string; refresh_expires_at: string; }
interface AuthResponse { user: User; tokens: AuthTokens; new_user: boolean; }

interface Macros { calories: number; protein_g: number; carbs_g: number; fat_g: number; }   // numbers rounded to 1 dp

interface MealSlotConfig { slot: MealSlot; label: string; time: string /*HH:MM*/; enabled: boolean; }

// Profile sections — each is the body of PATCH /profile/{section}; GET /profile returns them flattened.
interface ProfilePersonal { full_name: string; date_of_birth: string | null; biological_sex: BiologicalSex | null;
  country_code: string /*ISO-3166 alpha-2, default NG*/; region: string | null /*NG: ISO 3166-2:NG code incl. FC*/;
  language: string /*BCP-47*/; weight_unit: "kg" | "lb"; height_unit: "cm" | "ft_in"; }           // units = display only
interface ProfileMeasurements { height_cm: number | null; weight_kg: number | null; target_weight_kg: number | null; } // canonical
interface ProfileGoals { goal: Goal | null; secondary_goals: SecondaryGoal[]; goal_description: string | null; }
interface ProfileActivity { activity_level: ActivityLevel | null; exercise_days_per_week: number | null; work_routine: WorkRoutine | null; }
interface ProfileFoodPreferences { food_categories: FoodCategoryPreference[]; cuisines: string[]; food_preference_notes: string | null; }
interface ProfileRestrictions { dietary_restrictions: { restriction: RestrictionCode; details: string | null }[]; }
interface ProfileAllergies { allergy_status: AllergyStatus; allergies: { allergen: AllergenCode; custom_name: string | null;
  severity: "unknown" | "mild" | "moderate" | "severe"; notes: string | null }[]; }
interface ProfileMealRoutine { meal_frequency: 2 | 3 | 4 | 5 | null /*null => custom*/; meal_slots: MealSlotConfig[];
  meal_preferences: { breakfast?: "skip"|"light"|"regular"|"heavy"; lunch?: …; dinner?: …; snacks?: "none"|"one"|"two"|"flexible" };
  wake_time: string | null; sleep_time: string | null; timezone: string; }
interface ProfileBudget { budget_period: BudgetPeriod | null; budget_amount: number | null; budget_min_amount: number | null; currency: string; }
interface ProfileSettings { theme: "system" | "light" | "dark"; hydration_target_ml: number | null; }
type Profile = ProfilePersonal & ProfileMeasurements & ProfileGoals & ProfileActivity & ProfileFoodPreferences &
  ProfileRestrictions & ProfileAllergies & ProfileMealRoutine & ProfileBudget & ProfileSettings &
  { first_name: string; onboarding_completed_at: string | null; updated_at: string };

interface Preferences {
  favourite_food_ids: string[]; disliked_food_ids: string[];
  excluded_ingredients: string[];   // free-text lowercase tokens, e.g. "beans", "pork"
  intolerances: string[];           // e.g. "lactose","gluten"
  updated_at: string;
}

interface NutritionTargets extends Macros {
  water_ml: number; method: string; // e.g. "mifflin_st_jeor"
  notes: string[];                  // human-readable caveats (never presented as medical prescription)
}

interface Food {                                                 // list/summary shape; full TS in src/index.ts
  id: string; slug: string; name: string; local_names: string[];  // alternative names incl. Nigerian spellings
  category: string; category_name: string; root_category: string;
  food_type: "ingredient" | "prepared_food" | "recipe" | "beverage"; region: string | null;
  cuisine: string | null; country_code: string | null; preparation_method: string | null;
  image_url: string | null; description: string; ingredients: string[];
  serving_size_g: number; serving_description: string;           // the food's default serving record
  has_nutrition: boolean;                                        // false → per_100g / per_serving are null
  per_100g: (Macros & { fiber_g: number | null }) | null;
  per_serving: Macros | null;                                    // derived server-side
  diet_tags: DietType[];                                         // diets it is compatible with
  allergens: string[];                                           // catalogue vocabulary (see below)
  allergen_status: "complete" | "derived" | "incomplete";        // incomplete is never treated as safe
  eligibility?: Eligibility; is_favourite?: boolean;             // only for an authenticated caller (for_me=true / detail)
  price_estimate: { amount: number; currency: string; per_g: number } | null;
  source: { name: string; reference: string | null; verification_status: VerificationStatus };
  status: "active" | "archived";
}
interface FoodCategory { slug: string; name: string; parent: string | null; sort_order: number; description: string;
  image_url: string | null; is_active: boolean; count: number; }                 // count includes subcategories
interface FoodCategoryDetail extends FoodCategory { path: {slug: string; name: string}[]; subcategories: FoodCategory[]; }
interface Eligibility { status: "eligible" | "excluded" | "requires_review" | "insufficient_data";
  reasons: { code: string; message: string; effect: "exclude" | "review" | "insufficient" | "info" }[]; }   // message names the ingredient
// FoodDetail, NutrientValue, FoodServing, DataSource, FoodServings, CalculationItem, CalculationResult,
// RecipeCalculationInput/Result: see src/index.ts and openapi.yaml.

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
- `GET /api/docs` → Swagger UI; `GET /api/docs/openapi.yaml`. Not served when `APP_ENV=production`.

### Auth
| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/auth/config` **public** | – | `200 { password_policy, google_enabled, terms_version, privacy_version, email_verification }` |
| POST | `/auth/register` **public** | `{full_name, email, password, confirm_password, accept_terms: true}` (password policy from `PASSWORD_*` env, default ≥ 8 chars with a letter and a number) | `201 AuthResponse` (email_verified=false; a 6-digit code is emailed; Terms + Privacy acceptance recorded) |
| POST | `/auth/login` **public** | `{email, password}` | `200 AuthResponse`; `401 INVALID_CREDENTIALS` (same for unknown email); `403 ACCOUNT_DISABLED` only after a correct password. A correct temporary password (staff invite) never starts a session: `403 PASSWORD_CHANGE_REQUIRED` and a 6-digit code by email, or `403 TEMP_PASSWORD_EXPIRED` |
| POST | `/auth/first-password` **public** | `{email, temporary_password, code, new_password, confirm_password}` | `200 AuthResponse`; also verifies the email. `409` if the password was already chosen |
| POST | `/auth/google` **public** | `{id_token, accept_terms?}` | `200/201 AuthResponse`. Token verified server-side (RS256 via Google JWKS, iss, aud ∈ `GOOGLE_CLIENT_IDS`, exp/iat, email_verified). New accounts need `accept_terms`. `503 NOT_CONFIGURED` without client IDs |
| POST | `/auth/refresh` **public** | `{refresh_token}` | `200 AuthTokens` |
| POST | `/auth/logout` | `{refresh_token}` | `204` (revokes that session) |
| POST | `/auth/logout-all` | – | `204` (revokes every session of the user) |
| GET | `/auth/me` | – | `200 User` (alias of `/me`) |
| POST | `/auth/verify-email` | `{code}` | `200 User` |
| POST | `/auth/resend-verification` | – | `204` |
| POST | `/auth/forgot-password` **public** | `{email, client?}` (`admin`: the link opens the dashboard at `ADMIN_URL`) | `202` always (no user enumeration) |
| POST | `/auth/reset-password` **public** | `{token, new_password, confirm_password}` | `204`; single use; revokes all sessions |

Verification codes: 6 digits, 15 min expiry, max 5 attempts, stored hashed. Password reset: a 256-bit random
token (stored as SHA-256) in a link `PASSWORD_RESET_URL?token=…` (default `nutriq://reset-password`), valid for
`PASSWORD_RESET_TTL` (30 min), single use; a new request invalidates older links. Inactive accounts
(`status` ≠ active) cannot sign in or refresh and get `403 ACCOUNT_DISABLED` on every endpoint. Delivery is via the
`Mailer` interface: `smtp` implementation (prod) or `log` implementation (dev — prints the code to the server log,
clearly labelled `DEV MAILER`). Selected by `MAIL_DRIVER`.

Unverified users may call `/me`, `/auth/*`, `/onboarding*`, `/profile`, `/preferences`, `/foods*`; other
endpoints return `403 EMAIL_NOT_VERIFIED`.

### Account
- `GET /me` → `User`
- `DELETE /me` body `{password}` (or `{confirm:"DELETE"}` for accounts without a password) → `204` hard-deletes user and all owned rows (cascade).
- `GET /me/export` → `200 { user, profile, preferences, meal_plans, hydration_entries, body_measurements, consents, message_preferences, profile_changes, conversations, exported_at }` (NDPA data portability).

### Onboarding
Nine steps: 1 personal, 2 measurements (optional), 3 goals, 4 activity, 5 food preferences, 6 restrictions + allergies,
7 meal routine, 8 budget (optional), 9 review.
- `GET /onboarding` → `{ current_step, completed_steps: number[], completed, data /*client draft*/, profile: Profile, updated_at }`
- `PUT /onboarding/progress` body `{current_step, data?}` → same shape (resume point + draft, ≤ 32 KB).
- `PUT /onboarding/step/{n}` body = that step's section (step 6: `ProfileRestrictions & ProfileAllergies`, allergy_status
  required; step 9: `{}`) → same shape. Saves straight into the profile tables, marks the step done, moves to n+1.
  Omitted fields keep their saved values, so `{}` skips the optional steps. 422 with per-field `details`.
- `POST /onboarding/complete` (no body) → `200 { user, profile, targets }`. Requires full name, goal, activity level and
  `allergy_status` ≠ unknown. Does **not** generate a plan; plan generation requires the explicit confirmation call below.

### Profile & preferences
- `GET /profile` → `Profile` (all sections, allergies and restrictions included).
- `PATCH /profile/{personal|measurements|goals|activity|preferences|restrictions|allergies|meal-routine|budget}` body =
  that section (partial: omitted fields keep their values; unknown fields → 422) → `{ profile, plans_flagged, changed_sections }`.
- `PUT /profile` body `{ personal, measurements, goals, activity, preferences, restrictions, allergies, meal_routine, budget, settings? }`
  → same shape; all sections saved in one transaction.
- `PATCH /profile` body `ProfileSettings` (theme, water target, `volume_unit` ml|fl_oz, `date_format` or null for the
  region's) → same shape.
- A newly chosen `country_code` must be a region that is not disabled, and a newly chosen `currency` an enabled
  currency (422 otherwise). A value the user already has is kept even if an admin disables it later.
- Changing restrictions or allergies flags every `active`/`draft` plan `needs_revalidation` in the same transaction
  (ids in `plans_flagged` and header `X-Plans-Flagged`). Measurement changes add a `body_measurements` row; important
  changes are logged in `profile_change_log` (section + field names only, never values).
- `GET /preferences` → `Preferences`; `PUT /preferences` (full object minus updated_at) → `{ preferences, plans_flagged }`
  (changes to `intolerances` or `excluded_ingredients` flag plans).
- `GET /nutrition/targets` → `NutritionTargets` (estimated maintenance energy; no automatic deficit or surplus for any goal).

### Foods (catalogue) — Phase 3, ADR-007
Nutrient values are stored per 100 g (or 100 ml) in `food_nutrients`, one row per nutrient with source, basis
(`measured | label | calculated | estimated`), verification status and review date. Tracked nutrients: energy_kcal,
protein, carbohydrate, fat, saturated_fat, fibre, sugars, sodium, potassium, calcium, iron, vitamin_a (µg RAE),
vitamin_c, vitamin_d (µg), monounsaturated_fat, polyunsaturated_fat, magnesium, zinc, phosphorus, vitamin_e (mg),
vitamin_b12 (µg), folate (µg DFE). A missing value is absent, never zero. An `estimated` value can never be `verified`.
Value statuses: verified | estimated | unverified | rejected (rejected values are ignored by the engine). A food is
`incomplete` when energy or a macro is missing. Categories are a tree (`food_categories.parent_slug`) that admins
extend through the API, e.g. rice_grains › white_rice | brown_rice | ofada_rice | jollof_rice | fried_rice and
fish_seafood › freshwater_fish | saltwater_fish | shellfish | smoked_fish | dried_fish.
Allergen vocabulary: peanut, tree_nut, milk, egg, fish, shellfish, soy, wheat_gluten, sesame. Each food carries
`allergen_status`: `complete` (reviewed), `derived` (from ingredients) or `incomplete` (imports default to this).

- `GET /foods?q=&category=&food_type=&cuisine=&ingredient=&diet=&attribute=&preparation_method=&min_protein=&max_kcal=&country=&verification=&exclude_allergens=egg,peanut&ids=&has_nutrition=true&for_me=true&sort=&limit=20&cursor=`
  → paginated `Food[]` with `total`. `sort`: name | relevance | popular | newest | energy_asc | energy_desc | protein_desc
  (default relevance with q, otherwise name). `min_protein` (g/100 g) and `max_kcal` (kcal/100 g) only match foods
  that have the value. `exclude_allergens` also drops foods whose allergen data is incomplete. `for_me=true` (signed
  in) adds `eligibility` and `is_favourite` to each item; results are computed per request and never cached. Category includes its subcategories. q is a full-text prefix match over
  names, alternative names, cuisine, category and ingredients, plus trigram similarity for spelling variants; tone
  marks are ignored (àmàlà = amala).
- `GET /foods/search?q=` (q ≥ 2 chars; same filters) → ranked page; the first page is saved to the caller's recent searches.
- `GET /foods/search/recent` → `{query, searched_at}[]` (10 newest, caller only); `DELETE` clears them → 204.
- `GET /foods/popular?limit=` → `Food & {users}` by distinct users who accepted/ate it in 90 days (empty without usage).
- `GET /foods/categories` → `FoodCategory[]` (active only); `GET /foods/categories/{slug}` → `FoodCategoryDetail`.
- `GET /foods/{id}/eligibility` → `Eligibility` for the caller; `POST /foods/eligibility` `{food_ids}` (1–50) →
  `{items: (Eligibility & {food_id})[], not_found}`. Precedence: excluded > insufficient_data > requires_review > eligible.
  Checks allergies at ingredient level (with the "via" ingredient), incomplete allergen data (insufficient, never
  safe), may-contain (review), diets (vegan/vegetarian/pescatarian), halal, low sodium and excluded ingredients.
- `GET /users/me/favourites/foods` → paginated `FavouriteFood[]` (newest first, caller only);
  `POST /users/me/favourites/foods/{foodId}` → 200 `{food_id, is_favourite}` (idempotent, max 200); `DELETE` → 204.
- `GET /foods/{id}` → `FoodDetail` (nutrients, missing_nutrients, servings, allergen_details, ingredient_details,
  images, sources, verification summary). Archived foods → 404.
- `GET /foods/{id}/servings` → `{food_id, servings, conversions}`; conversions list every unit the food can be measured
  in and how (mass: universal; serving: the food's record; density: from its volume record).
- `GET /foods/{id}/nutrition?quantity=&unit=|serving_id=` → `CalculationResult` for one item (default: one default serving).

Calculation (verified users; deterministic Go engine, no AI):
- `POST /nutrition/calculate` `{items: CalculationItem[]}` (1–100 items; `unit` with `quantity`, or `serving_id`
  with quantity = number of servings) → `CalculationResult`. Mass units (g, kg, oz, lb) are universal. Volume
  units (ml, l, cup, tbsp, tsp, fl_oz) need a food-specific record. Count units (piece, slice, serving, bowl, plate, wrap,
  ball, stick, handful, fillet, tin, wedge) need the food's own serving record. No universal cup or piece weight is
  assumed: an unsupported unit → 422 with `details["items[i].unit"]`.
- `POST /nutrition/calculate-recipe` (alias `POST /recipes/calculate`) `{items, servings, cooked_weight_g?, yield_factor?,
  scale_to_servings?}` → `RecipeCalculationResult` with `finished_weight_g` and `calculation_method`
  (`raw_weight` | `cooked_weight` | `yield_factor`).
- Rounding: energy to whole kcal, everything else to 0.1, once, after summing raw values.
- Warnings (`{code, message, food_id?, nutrient?}`): `NO_NUTRITION_DATA`, `PARTIAL_TOTAL`, `NUTRIENT_UNAVAILABLE`,
  `ESTIMATED_VALUES`, `UNVERIFIED_VALUES`, `ASSUMED_SERVING` (several serving records match a count unit; the
  default/first is used), `RAW_WEIGHT_BASIS` (no cooked weight, so per 100 g uses raw ingredient weight).

Admin (role `admin` or `nutrition_data_manager`, checked in the database on every request; others → 403 FORBIDDEN).
Every write is recorded in `food_audit_log`. Grant a role with `go run ./cmd/admin grant-role -email … -role …`.
- `GET /admin/catalogue/lookups`; `GET /admin/catalogue/quality` (data-quality issues); `GET|POST /admin/foods`;
  `GET|PUT|PATCH|DELETE /admin/foods/{id}` (DELETE archives); `POST /admin/foods/{id}/archive|restore|review`;
  `GET /admin/foods/{id}/audit`; `POST /admin/foods/{id}/nutrients`, `PATCH|DELETE /admin/foods/{id}/nutrients/{code}`;
  `POST /admin/foods/{id}/servings`; `GET|POST /admin/food-categories`, `PATCH /admin/food-categories/{slug}`
  (no cycles; cannot deactivate while active foods remain); `GET|POST /admin/food-data-sources` (licence,
  attribution, access_date).
- Imports: `POST /admin/foods/import` `{format: "json"|"csv", mode: "create_only"|"upsert", filename?, content}` (source slug is a per-record field) (≤ 5 MB,
  ≤ 5000 records) → 202 job; the worker processes it in the background. `GET /admin/food-imports[/{id}]` → job with
  counts and failed records. Imports validate and normalise every record, skip in-file and database duplicates
  (same slug, or same name + category + preparation + region), never overwrite curated foods, and leave empty
  nutrient cells missing rather than zero.
  Validation rejects implausible values (energy > 900 kcal/100 g, gram nutrients > 100 g, macros > 101 g,
  saturated fat > fat, sugars > carbohydrate), unknown units/allergens, more than one default serving or primary
  image, and non-https image URLs. Review cannot mark an `estimated` value `verified` (422).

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
`REPETITIVE`, `UNVERIFIED_NUTRITION`. A plan is `valid` when it has no errors. Generation requires an answered allergy question
(422 `details.allergy_status` while it is `unknown`) and a complete profile (422 with `details.profile` otherwise).
Restrictions are loaded from `user_allergies`, `user_dietary_restrictions` and `preferences` on every request and
enforced in code (engine, substitutions, validator, AI tool results), never by the AI prompt alone.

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

### Regions (Phase 11)
Supported countries NG, GH, KE, ZA, GB, US, CA and currencies NGN, GHS, KES, ZAR, GBP, USD, CAD
(docs/regional-configuration.md). Configuration only: nothing here rewrites stored money or history.
- `GET /regions` → `{ regions: Region[], currencies: Currency[] }`: regions whose status is `active` or `beta`, enabled
  currencies. A region carries its defaults (currency, language, timezone, `measurement_system`, `date_format`,
  `first_day_of_week`) and `food_coverage` (`curated | partial | none`). Allowed before email verification.
- Admin (role `admin`): `GET /admin/regions` (all), `PATCH /admin/regions/{code}` (partial `RegionPatch`, audited;
  `409` when disabling the last active region), `PATCH /admin/currencies/{code}` `{ enabled }` (`409` while a
  selectable region uses it by default), `GET /admin/{regions|currencies}/{code}/audit`.

### Feature flags and experiments (Phase 11)
Evaluated on the server for the authenticated user (docs/feature-flags.md, docs/experimentation.md). Country and
tier come from the database, never from the client. Requires a verified email.
- `GET /flags` → `{ flags: { [key]: boolean }, experiments: { [key]: { variant, enrolled, status } } }`. Unknown
  flags are off. Running experiments enrol eligible users on first evaluation (stored, stable). Paused: no new
  enrolment. Rolled back: everyone `control`. Completed: everyone gets the winner. Drafts are not listed.
  `feature.assistant`, `feature.recommendations` and `feature.households` are also enforced: when off for the user, those
  endpoints return `403 FEATURE_DISABLED`.
- `POST /experiments/{key}/exposures` (no body) → `{ recorded }` (true only for enrolled users of a running experiment).
- `POST /experiments/{key}/conversions` `{ metric, value?, idempotency_key }` → `{ recorded }`. `metric` must be the
  experiment's primary or a guardrail metric (422). Duplicate idempotency keys record nothing.
- Admin (role `admin`, all audited): `GET|POST /admin/flags`, `PATCH /admin/flags/{key}` (setting `enabled: false` is
  the instant rollback), `GET /admin/flags/{key}/audit`; `GET|POST /admin/experiments`, `GET|PATCH
  /admin/experiments/{key}` (variants, targeting and metrics only while `draft`, else 409),
  `POST /admin/experiments/{key}/{start|pause|complete|rollback}` (`complete` takes `{ winning_variant }`),
  `GET /admin/experiments/{key}/results` (per variant: assigned, exposed, per-metric converted users, total and
  conversion rate over exposed users; no significance test), `GET /admin/experiments/{key}/audit`.

### Product analytics (Phase 11)
Business analytics only (docs/product-analytics.md). Events are stored against a pseudonymous subject id, with the
user's country and tier added on the server. Health, diet, allergy, weight, amounts and free text are never accepted.
- `POST /analytics/events` `{ events: [{ id (uuid), name, occurred_at, properties, platform: ios|android|web, app_version? }] }`
  (1–50, own 60/min limit, allowed before email verification) → `202 { accepted, duplicates, rejected: [{ index, reason }], opted_out }`.
  Unknown events or properties, and string values that are not short identifiers (`^[A-Za-z0-9_.:-]{1,64}$`), are
  rejected per event. Timestamps more than 7 days old or in the future become the receive time.
- `GET /analytics/consent` → `{ enabled }` (default true); `PUT /analytics/consent` `{ enabled }`. Turning it off deletes
  the user's collected events and stops collection. Deleting the account deletes everything.
- Admin (role `admin` or `analyst`, aggregates only): `GET /admin/analytics/overview?from&to` (DAU series, WAU, MAU,
  active in range, signups, paid starts, churn, paid subscribers, active by country with groups under 5 suppressed),
  `GET /admin/analytics/events?from&to`, `GET /admin/analytics/funnel?steps=a,b,c&from&to&window_hours`,
  `GET /admin/analytics/retention?weeks` (weekly cohorts), `GET /admin/analytics/export.csv?from&to` (daily aggregates),
  `GET /admin/analytics/screens?from&to` (screens open now, use and exits per screen, sign-up and onboarding steps).

### Messages from the dashboard
docs/messages.md. Nobody gets news without saying yes.
- `GET /me/message-preferences` → `{ news_push, news_email, asked }`; `PUT` `{ news_push, news_email }` (both required).
- `POST /unsubscribe` `{ token }` (no sign-in, 30/min per IP) → `204`; `404` for an unknown token.
- Admin (role `admin`): `POST /admin/messages` `{ id, channel: push|email, kind: news|service, content: { subject?, title,
  body, stories?, screen }, audience: { tiers, countries } }` queues it and answers with the message. The client makes `id`;
  the same `id` again sends nothing. `409` when nobody can receive it. `POST /admin/messages/test` (same body, only to the
  caller) → `204`; `GET /admin/messages/reach?channel&kind&tiers&countries` → `{ people, phones }`;
  `GET /admin/messages?before` → `{ items, next_before }`; `POST /admin/messages/{id}/cancel`.
- A notification carries `{ kind: "message", screen }`. The app opens only screens it knows, otherwise Home.

### Live health
- `GET /admin/health?minutes=60` (role `admin`, 1–10080) → `{ as_of, minutes, endpoints, providers, failures }`. An endpoint
  is a method and route pattern. A 5xx answer is a failure; a 4xx answer, or a 503 because something is not set up, counts
  as `refused`. `state` is `failing` when the latest call failed and `unsteady` when only earlier ones did.

### Feedback and food corrections (Phase 11)
docs/user-feedback.md. Requires a verified email; 30 requests an hour and 20 submissions a day per user.
- `POST /feedback` `FeedbackInput` → `201 FeedbackItem`. `kind`: `rating` (needs `rating` 1–5), `comment`, `issue`,
  `feature_request` (need `message` ≥ 3 chars), `food_correction` (needs `food_id` and
  `correction { field, suggested_value, source? }`). A food correction is a report only: it never changes the catalogue.
- `GET /feedback` → `{ items }` (own, latest 50); `GET /feedback/{id}` (own only, with attachment metadata).
- `POST /feedback/{id}/attachments` `{ content_type: image/png|image/jpeg, data_base64 }` → `201 FeedbackAttachment`.
  ≤ 3 MB, ≤ 4096×4096, max 3, only while `status = new`. Images are re-encoded, which strips metadata such as location.
- Admin inbox (role `admin` or `nutrition_data_manager`): `GET /admin/feedback?status&kind&food_id&before&limit`
  → `{ items, next_before }`; `GET /admin/feedback/summary`; `GET /admin/feedback/{id}` (with triage history);
  `PATCH /admin/feedback/{id}` `{ status: new|in_review|resolved|dismissed, priority: low|normal|high,
  resolution_note }` (audited; the note is shown to the user); `GET /admin/feedback/{id}/attachments/{aid}` (image bytes).

### Food recommendations (Phase 11)
docs/recommendation-engine.md. Requires a verified email. Suggestions only ever contain foods whose eligibility is
`eligible` for the caller (allergies, diet, religious rules, explicit dislikes); learned preferences only reorder them.
- `GET /recommendations/foods?slot=breakfast|lunch|dinner|snack&limit` (default 10, max 50) → `FoodSuggestions`
  `{ slot, suggestions[{ food_id, name, category, cuisine, image_url, serving_description, verification_status,
  score, reasons[{ code, text, weight }] }], filtered { safety, disliked, feedback } }`. Reasons add up to the score.
- `POST /recommendations/feedback` `{ food_id, signal, alternative_food_id?, slot? }` → `201` item. Signals: `like`,
  `dislike`, `not_interested`, `too_expensive`, `too_difficult`, `incorrect_portion`, `unavailable_locally`,
  `eaten_recently`, `preferred_alternative` (needs `alternative_food_id`). `GET` lists own; `DELETE /{id}` removes one.
- `GET /recommendations/preferences` → `{ items: InferredPreference[] }`; `PATCH` `{ dimension, key, status:
  inferred|confirmed|rejected }` → `{ items }`; `DELETE ?include_feedback=true` → `204` (profile is untouched).

### Households (Phase 11)
docs/households.md. Requires a verified email. One household per user, up to 8 members. Profiles are never merged.
Members see each other's display name and role only; `food_safety` (allergy status, allergies with severity,
dietary restrictions) appears for a member only while they have `share_food_safety` on (and always for yourself).
- `POST /households` `{ name }` → `201 Household`; `GET /households/me` → `Household` (404 when not in one);
  `PATCH /households/me` `{ name }` and `DELETE /households/me` (owner).
- `PATCH /households/me/membership` `{ display_name?, share_food_safety? }` (own only); `DELETE` leaves (an owner
  with other members gets `409` until they hand over).
- Invites (owner; adults can invite `member`s): `POST /households/me/invites` `{ role: adult|member }` → `201`
  with `code` (shown once, stored hashed, one use, 7 days); `GET` lists open invites without codes;
  `DELETE /households/me/invites/{id}`. `POST /households/join` `{ code }` (10 an hour) → `Household`.
- Owner: `PATCH /households/me/members/{userID}` `{ role: owner|adult|member }` (`owner` hands over);
  `DELETE /households/me/members/{userID}`. `GET /households/me/events` → membership history.
- `GET /households/me/foods/{id}/check` → `{ food_id, food_name, conflict, not_shared, members[{ user_id,
  display_name, is_you, shared, status: eligible|excluded|requires_review|insufficient_data|not_shared, reasons }] }`.
  Uses the normal eligibility rules per member; members who do not share are never evaluated.

### Subscription
Native in-app subscriptions through RevenueCat (ADR-008, docs/subscriptions.md). The backend is authoritative:
state changes only from authenticated RevenueCat webhooks or the RevenueCat REST API, never from the client.
Tiers `free | plus | premium`; statuses `active | trialing | cancelled | grace_period | billing_issue | expired | revoked`.
Access is computed at read time: a paid row whose `expires_at` (and grace period) has passed grants nothing.
- `GET /subscriptions/status` (also `GET /subscriptions`) → status: `tier`, `status`, `has_premium_access`,
  `plan_code`, `billing_interval`, `product_id`, `store`, `is_trial`, `will_renew`, `expires_at`,
  `grace_period_expires_at`, `cancelled_at`, `billing_issue_at`, `refunded_at`, `environment`, `management_url`,
  `entitlements[]`, `usage.ai_chat { used, limit, window }`, `billing { provider, purchases_enabled, sync_enabled }`.
- `GET /subscriptions/offerings` → `{ plans[], current_plan_code, current_tier, billing }`. Plans carry store product
  ids (iOS id; Android `subscription:baseplan`) and features, **never prices**: the app shows the store's price.
  AI features are omitted when the server has no AI provider.
- `GET /subscriptions/entitlements` → `{ tier, entitlements: [{ code, name, description, granted, daily_limit, minimum_tier }] }`.
- `GET /subscriptions/history?before&limit` → `{ items, next_before }` (caller's own changes only).
- `POST /subscriptions/sync`, `POST /subscriptions/restore` (no body) → `{ status, changed, restored }`. Reads RevenueCat
  for the authenticated user id only. `503 NOT_CONFIGURED` without a secret key; `503 SERVICE_UNAVAILABLE` if unreachable.
- `POST /webhooks/revenuecat` (**public**, server-to-server): `Authorization` must equal `REVENUECAT_WEBHOOK_AUTH`
  and/or `X-RevenueCat-Webhook-Signature` must verify. Stored once per event id, then processed; returns 200
  `{ status: processed | ignored | duplicate | queued_for_retry }`. `401` bad credentials, `503` when unconfigured.
- `GET /subscription` (deprecated) → `{ tier, status, renews_at, provider }` for old app builds.

### Admin dashboard
For `apps/admin` (docs/admin-dashboard.md). `GET /admin/me` → `{ id, email, full_name, role, setup }` is for every staff role (`admin`,
`nutrition_data_manager`, `analyst`); everything else here needs role `admin`. Every change is written to the audit log.
- `GET /admin/overview`; `GET /admin/audit?area&key&before&limit` → `{ items, next_before }`.
- `GET /admin/users?q&role&status&paid&before&before_id&limit`; `GET /admin/users/{id}`;
  `PATCH /admin/users/{id}` `{ role?, status?: active|suspended, reason }` → 204 (never your own account; suspending ends
  sessions); `POST /admin/users/{id}/sign-out` → 204; `POST /admin/users/{id}/sync-purchases`.
- `POST /admin/invites` `{ email, full_name, role }` → `{ user_id, expires_at, email_sent }`. `expires_at` is null when the person
  already had a verified account and keeps their password. `POST /admin/users/{id}/invite` sends an open invite again;
  `DELETE` cancels it. 30 invite calls an hour per admin. Users carry `invite_expires_at` until they choose a password.
- `GET /admin/plans`; `PATCH /admin/plans/{code}` `{ name?, is_active?, recommended?, sort_order? }` (never changes what
  the store charges); `PATCH /admin/plan-features/{code}` `{ name?, description?, available? }` → 204;
  `PUT /admin/plan-features/{code}/tiers/{tier}` `{ granted, daily_limit }` → 204.
- `GET /admin/revenue?from&to` (dates, at most 366 days); `POST /admin/purchase-events/{id}/retry` → `{ outcome }`.
- `GET /admin/prices?store=app_store|play_store|test_store` → prices read live from RevenueCat, plus any open change.
- `GET /admin/price-changes`; `POST /admin/price-changes` `{ store, reason, items: [{ product_id, region, currency,
  amount }], start_date?, keep_existing_price?, match_other_countries }` prepares a change and changes nothing in the
  store. `amount` is decimal text. Poll `GET /admin/price-changes/{id}` until `status` is `ready`.
  `POST …/{id}/apply` `{ review_hash, confirm_large }` sends it to the store; `409` if what was reviewed is no longer what
  would be applied. `POST …/{id}/discard`. Statuses: `preparing | ready | blocked | no_change | applying | applied |
  failed | discarded | expired`. `503 NOT_CONFIGURED` without `REVENUECAT_V2_API_KEY`.

Entitlements (subscription_entitlements; tier mapping in subscription_tier_entitlements):
| Code | Free | Plus | Premium | Enforced at |
|---|---|---|---|---|
| `ai_chat` | 5 / 24 h | 30 / 24 h | 100 / 24 h | `POST /assistant/conversations/{id}/messages` → `429 AI_LIMIT_REACHED` |
| `advanced_meal_plans` | – | ✓ | ✓ | `POST /meal-plans/generate` with `period=monthly` or AI; `replace` with `use_ai`; assistant plan tools |
| `nutrition_insights` | – | ✓ | ✓ | `POST /progress/insights` |
| `advanced_progress_reports` | – | – | ✓ | `GET /progress/summary?period=month`, insights for a month |

`403 PREMIUM_REQUIRED` details: `entitlement`, `feature`, `required_tier`, `current_tier`.
`429 AI_LIMIT_REACHED` details: `limit`, `used`, `window_hours`, `current_tier`, `upgrade_tier`.
