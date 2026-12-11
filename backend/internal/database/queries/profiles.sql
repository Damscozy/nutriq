-- name: GetOnboardingState :one
SELECT * FROM onboarding_states WHERE user_id = $1;

-- name: UpsertOnboardingState :one
INSERT INTO onboarding_states (user_id, current_step, data, updated_at)
VALUES ($1, $2, $3, now())
ON CONFLICT (user_id) DO UPDATE SET current_step = EXCLUDED.current_step, data = EXCLUDED.data, updated_at = now()
RETURNING *;

-- name: GetProfile :one
SELECT * FROM profiles WHERE user_id = $1;

-- name: UpsertProfile :one
INSERT INTO profiles (
    user_id, first_name, date_of_birth, gender, country_code, height_cm, weight_kg, target_weight_kg, unit_system,
    goal, diet_type, diet_type_other, activity_level, exercise_days_per_week, wake_time, sleep_time, work_routine,
    meal_frequency, meal_slots, budget_amount, budget_period, currency, timezone, language, theme, hydration_target_ml,
    updated_at
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26,
    now()
)
ON CONFLICT (user_id) DO UPDATE SET
    first_name = EXCLUDED.first_name, date_of_birth = EXCLUDED.date_of_birth, gender = EXCLUDED.gender,
    country_code = EXCLUDED.country_code, height_cm = EXCLUDED.height_cm, weight_kg = EXCLUDED.weight_kg,
    target_weight_kg = EXCLUDED.target_weight_kg, unit_system = EXCLUDED.unit_system, goal = EXCLUDED.goal,
    diet_type = EXCLUDED.diet_type, diet_type_other = EXCLUDED.diet_type_other, activity_level = EXCLUDED.activity_level,
    exercise_days_per_week = EXCLUDED.exercise_days_per_week, wake_time = EXCLUDED.wake_time,
    sleep_time = EXCLUDED.sleep_time, work_routine = EXCLUDED.work_routine, meal_frequency = EXCLUDED.meal_frequency,
    meal_slots = EXCLUDED.meal_slots, budget_amount = EXCLUDED.budget_amount, budget_period = EXCLUDED.budget_period,
    currency = EXCLUDED.currency, timezone = EXCLUDED.timezone, language = EXCLUDED.language, theme = EXCLUDED.theme,
    hydration_target_ml = EXCLUDED.hydration_target_ml, updated_at = now()
RETURNING *;

-- name: GetPreferences :one
SELECT * FROM preferences WHERE user_id = $1;

-- name: UpsertPreferences :one
INSERT INTO preferences (user_id, favourite_food_ids, disliked_food_ids, excluded_ingredients, allergies, intolerances, preferred_cuisines, updated_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, now())
ON CONFLICT (user_id) DO UPDATE SET
    favourite_food_ids = EXCLUDED.favourite_food_ids, disliked_food_ids = EXCLUDED.disliked_food_ids,
    excluded_ingredients = EXCLUDED.excluded_ingredients, allergies = EXCLUDED.allergies,
    intolerances = EXCLUDED.intolerances, preferred_cuisines = EXCLUDED.preferred_cuisines, updated_at = now()
RETURNING *;

-- name: FlagPlansForRevalidation :many
UPDATE meal_plans
SET previous_status = status, status = 'needs_revalidation', updated_at = now()
WHERE user_id = $1 AND status IN ('active', 'draft')
RETURNING id;
