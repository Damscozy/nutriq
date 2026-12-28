-- name: GetOnboardingProgress :one
SELECT * FROM onboarding_progress WHERE user_id = $1;

-- name: UpsertOnboardingProgress :one
INSERT INTO onboarding_progress (user_id, current_step, completed_steps, data, updated_at)
VALUES ($1, $2, $3, $4, now())
ON CONFLICT (user_id) DO UPDATE SET current_step = EXCLUDED.current_step, completed_steps = EXCLUDED.completed_steps,
    data = EXCLUDED.data, updated_at = now()
RETURNING *;

-- name: GetProfile :one
SELECT * FROM profiles WHERE user_id = $1;

-- name: UpsertProfile :one
INSERT INTO profiles (
    user_id, first_name, date_of_birth, biological_sex, country_code, region, height_cm, weight_kg, target_weight_kg,
    weight_unit, height_unit, goal, secondary_goals, goal_description, activity_level, exercise_days_per_week,
    food_preference_notes, allergy_status, wake_time, sleep_time, work_routine, meal_frequency, meal_slots,
    meal_preferences, budget_amount, budget_min_amount, budget_period, currency, timezone, language, theme,
    hydration_target_ml, volume_unit, date_format, updated_at
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25,
    $26, $27, $28, $29, $30, $31, $32, $33, $34, now()
)
ON CONFLICT (user_id) DO UPDATE SET
    first_name = EXCLUDED.first_name, date_of_birth = EXCLUDED.date_of_birth, biological_sex = EXCLUDED.biological_sex,
    country_code = EXCLUDED.country_code, region = EXCLUDED.region, height_cm = EXCLUDED.height_cm,
    weight_kg = EXCLUDED.weight_kg, target_weight_kg = EXCLUDED.target_weight_kg, weight_unit = EXCLUDED.weight_unit,
    height_unit = EXCLUDED.height_unit, goal = EXCLUDED.goal, secondary_goals = EXCLUDED.secondary_goals,
    goal_description = EXCLUDED.goal_description, activity_level = EXCLUDED.activity_level,
    exercise_days_per_week = EXCLUDED.exercise_days_per_week, food_preference_notes = EXCLUDED.food_preference_notes,
    allergy_status = EXCLUDED.allergy_status, wake_time = EXCLUDED.wake_time, sleep_time = EXCLUDED.sleep_time,
    work_routine = EXCLUDED.work_routine, meal_frequency = EXCLUDED.meal_frequency, meal_slots = EXCLUDED.meal_slots,
    meal_preferences = EXCLUDED.meal_preferences, budget_amount = EXCLUDED.budget_amount,
    budget_min_amount = EXCLUDED.budget_min_amount, budget_period = EXCLUDED.budget_period,
    currency = EXCLUDED.currency, timezone = EXCLUDED.timezone, language = EXCLUDED.language, theme = EXCLUDED.theme,
    hydration_target_ml = EXCLUDED.hydration_target_ml, volume_unit = EXCLUDED.volume_unit,
    date_format = EXCLUDED.date_format, updated_at = now()
RETURNING *;

-- name: SetProfileOnboardingCompleted :exec
UPDATE profiles SET onboarding_completed_at = COALESCE(onboarding_completed_at, now()) WHERE user_id = $1;

-- name: GetPreferences :one
SELECT * FROM preferences WHERE user_id = $1;

-- name: UpsertPreferences :one
INSERT INTO preferences (user_id, disliked_food_ids, excluded_ingredients, intolerances, updated_at)
VALUES ($1, $2, $3, $4, now())
ON CONFLICT (user_id) DO UPDATE SET
    disliked_food_ids = EXCLUDED.disliked_food_ids,
    excluded_ingredients = EXCLUDED.excluded_ingredients, intolerances = EXCLUDED.intolerances, updated_at = now()
RETURNING *;

-- name: FlagPlansForRevalidation :many
UPDATE meal_plans
SET previous_status = status, status = 'needs_revalidation', updated_at = now()
WHERE user_id = $1 AND status IN ('active', 'draft')
RETURNING id;

-- name: ListAllergies :many
SELECT * FROM user_allergies WHERE user_id = $1 ORDER BY created_at, allergen;

-- name: DeleteAllergies :exec
DELETE FROM user_allergies WHERE user_id = $1;

-- name: InsertAllergy :one
INSERT INTO user_allergies (user_id, allergen, custom_name, severity, notes)
VALUES ($1, $2, $3, $4, $5)
RETURNING *;

-- name: ListDietaryRestrictions :many
SELECT * FROM user_dietary_restrictions WHERE user_id = $1 ORDER BY created_at, restriction;

-- name: DeleteDietaryRestrictions :exec
DELETE FROM user_dietary_restrictions WHERE user_id = $1;

-- name: InsertDietaryRestriction :one
INSERT INTO user_dietary_restrictions (user_id, restriction, details)
VALUES ($1, $2, $3)
RETURNING *;

-- name: ListFoodPreferences :many
SELECT * FROM user_food_preferences WHERE user_id = $1 ORDER BY preference_type, value;

-- name: DeleteFoodPreferences :exec
DELETE FROM user_food_preferences WHERE user_id = $1;

-- name: InsertFoodPreference :exec
INSERT INTO user_food_preferences (user_id, preference_type, value) VALUES ($1, $2, $3)
ON CONFLICT DO NOTHING;

-- name: LogProfileChange :exec
INSERT INTO profile_change_log (user_id, section, fields, source) VALUES ($1, $2, $3, $4);

-- name: ListProfileChanges :many
SELECT * FROM profile_change_log WHERE user_id = $1 ORDER BY changed_at DESC LIMIT $2;
