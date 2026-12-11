# ADR-004: Meal planning engine & nutrition data provenance

**Status:** Accepted

## Nutrition data provenance
Every food row stores `source_name`, `source_reference`, `verification_status` (originally `verified | unverified | pending_review`; see ADR-007 for the current vocabulary),
`serving_size_g` and macros **per 100 g**. Seed data rules:
- Single-ingredient foods use published USDA FoodData Central SR Legacy values, cited by NDB number in
  `source_reference`. Because the seed values were transcribed rather than imported from the FDC API, they are marked
  `unverified` until an automated importer confirms them; only machine-checked rows may be marked `verified`
  (enforced by `internal/foods/seed_test.go`, which also checks every row's energy against its macros).
- Composite Nigerian dishes (jollof rice, egusi, moi moi, akara, efo riro, …) vary by recipe; seeded values are
  recipe-based estimates marked `pending_review` with `source_name = "NutriQ recipe estimate (requires verification)"`.
  The app shows an "Estimate" badge for `pending_review` foods and an "Unverified" note for `unverified` ones.
- Price estimates (NGN per 100 g) are indicative Lagos market figures for budgeting only, and are labelled as estimates in the app.
- No value is invented without being labelled. A `FoodSource` interface allows future importers
  (USDA FDC API, West African Food Composition Table) to upsert verified data.

## Targets
`nutrition.Calculator` uses Mifflin-St Jeor BMR × activity factor, then goal adjustment
(lose −15 %, gain +12 %, build muscle +8 % with protein 1.8 g/kg, maintain/others 0 %), protein 1.2–1.8 g/kg,
fat 25–30 % of energy, carbs remainder. Floors: never below 1,200 kcal (female) / 1,500 kcal (male/other).
If age/height/weight are missing, targets are not fabricated; the dashboard shows "complete your profile".
Hydration recommendation: 30–35 ml/kg adjusted for activity, presented as a guideline with a disclaimer, user-editable.

## Planning engine (`internal/mealplans/engine`)
Deterministic, catalogue-based and also used to post-process AI proposals:
1. Filter candidate foods by diet, allergies, intolerances, exclusions, dislikes; boost favourites & preferred cuisines.
2. Split daily targets across enabled meal slots (e.g. 3 meals: 30/40/30; snacks 10 % each).
3. Compose each meal from templates (base starch + protein + vegetable/side) using catalogue categories;
   rotate to avoid repeating the same main within 2 days.
4. Scale item grams (clamped 20–600 g, rounded to 5 g) to hit the slot calorie target, then check protein.
5. Estimate cost from `price_estimate` and respect budget (prefer cheaper candidates when over budget).
Deterministic given a seed so tests are stable. Plans produced only by the engine have `source = "engine"`.

## Validator (`internal/nutrition/validator`)
Errors: any item violating allergies/intolerances/exclusions/diet; unknown food; daily calories outside ±15 % of target;
meal with no items. Warnings: protein < 80 % target, over budget, unverified foods, repetition.
Substitution (`/substitutes`) computes grams so energy (or protein for protein-dominant items) matches; foods are
never assumed equivalent without this portion calculation.
