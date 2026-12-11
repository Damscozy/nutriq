-- name: CreateMealPlan :one
INSERT INTO meal_plans (user_id, title, status, period, start_date, end_date, source, targets, validation)
VALUES ($1, $2, 'draft', $3, $4, $5, $6, $7, $8)
RETURNING *;

-- name: GetMealPlan :one
SELECT * FROM meal_plans WHERE id = $1 AND user_id = $2;

-- name: GetMealPlanForUpdate :one
SELECT * FROM meal_plans WHERE id = $1 AND user_id = $2 FOR UPDATE;

-- name: GetActiveMealPlan :one
SELECT * FROM meal_plans WHERE user_id = $1 AND status = 'active';

-- name: ListMealPlans :many
SELECT * FROM meal_plans
WHERE user_id = $1 AND (sqlc.narg('status')::text IS NULL OR status = sqlc.narg('status')::text)
ORDER BY created_at DESC
LIMIT 100;

-- name: SetMealPlanValidation :exec
UPDATE meal_plans SET validation = $3, updated_at = now() WHERE id = $1 AND user_id = $2;

-- name: SetMealPlanStatus :one
UPDATE meal_plans
SET status = sqlc.arg('status')::text, previous_status = NULL,
    activated_at = CASE WHEN sqlc.arg('status')::text = 'active' THEN now() ELSE activated_at END,
    updated_at = now()
WHERE id = $1 AND user_id = $2
RETURNING *;

-- name: ArchiveActivePlans :exec
UPDATE meal_plans SET status = 'archived', updated_at = now()
WHERE user_id = $1 AND (status = 'active' OR (status = 'needs_revalidation' AND previous_status = 'active'));

-- name: DeleteMealPlan :execrows
DELETE FROM meal_plans WHERE id = $1 AND user_id = $2 AND status IN ('draft', 'archived');

-- name: CreateMeal :one
INSERT INTO meals (plan_id, user_id, date, slot, custom_label, scheduled_time, name, description, image_url, instructions,
                   prep_minutes, review_status, recommendation_reason)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
RETURNING *;

-- name: CreateMealItem :one
INSERT INTO meal_items (meal_id, food_id, position, grams, household_measure)
VALUES ($1, $2, $3, $4, $5)
RETURNING *;

-- name: DeleteMealItems :exec
DELETE FROM meal_items WHERE meal_id = $1;

-- name: UpdateMealItemFood :exec
UPDATE meal_items SET food_id = $2, grams = $3, household_measure = $4 WHERE id = $1;

-- name: ListMealsByPlan :many
SELECT * FROM meals WHERE plan_id = $1 AND user_id = $2 ORDER BY date, scheduled_time, created_at;

-- name: ListMealsInRange :many
SELECT m.* FROM meals m
JOIN meal_plans p ON p.id = m.plan_id
WHERE m.user_id = $1 AND p.status = 'active' AND m.date BETWEEN sqlc.arg('from_date') AND sqlc.arg('to_date')
ORDER BY m.date, m.scheduled_time, m.created_at;

-- name: GetMeal :one
SELECT * FROM meals WHERE id = $1 AND user_id = $2;

-- name: GetMealForUpdate :one
SELECT * FROM meals WHERE id = $1 AND user_id = $2 FOR UPDATE;

-- name: ListItemsForMeals :many
SELECT * FROM meal_items WHERE meal_id = ANY ($1::uuid[]) ORDER BY meal_id, position;

-- name: ListItemsForMeal :many
SELECT * FROM meal_items WHERE meal_id = $1 ORDER BY position;

-- name: GetMealItem :one
SELECT mi.* FROM meal_items mi JOIN meals m ON m.id = mi.meal_id
WHERE mi.id = $1 AND mi.meal_id = $2 AND m.user_id = $3;

-- name: SetMealReview :one
UPDATE meals SET review_status = $3, updated_at = now() WHERE id = $1 AND user_id = $2 RETURNING *;

-- name: ReplaceMealContent :one
UPDATE meals
SET name = $3, description = $4, instructions = $5, prep_minutes = $6, review_status = $7,
    recommendation_reason = $8, image_url = $9, updated_at = now()
WHERE id = $1 AND user_id = $2
RETURNING *;

-- name: SetMealStatus :one
UPDATE meals
SET status = sqlc.arg('status')::text, status_changed_at = sqlc.narg('status_changed_at')::timestamptz,
    completed_at = CASE WHEN sqlc.arg('status')::text = 'completed' THEN sqlc.narg('status_changed_at')::timestamptz ELSE NULL END,
    updated_at = now()
WHERE id = $1 AND user_id = $2
RETURNING *;

-- name: SetMealTime :one
UPDATE meals SET scheduled_time = $3, updated_at = now() WHERE id = $1 AND user_id = $2 RETURNING *;

-- name: SetMealFavourite :one
UPDATE meals SET is_favourite = $3, updated_at = now() WHERE id = $1 AND user_id = $2 RETURNING *;

-- name: TouchMeal :exec
UPDATE meals SET updated_at = now() WHERE id = $1;

-- name: ListFavouriteMeals :many
SELECT DISTINCT ON (lower(name)) * FROM meals
WHERE user_id = $1 AND is_favourite
ORDER BY lower(name), updated_at DESC;

-- name: UpdateFutureMealTimes :execrows
UPDATE meals m SET scheduled_time = $3, updated_at = now()
FROM meal_plans p
WHERE p.id = m.plan_id AND p.user_id = $1 AND p.status = 'active'
  AND m.slot = $2 AND m.status = 'planned' AND m.date >= sqlc.arg('from_date') AND m.slot <> 'custom';

-- name: GetMealAction :one
SELECT * FROM meal_actions WHERE user_id = $1 AND client_id = $2;

-- name: CreateMealAction :exec
INSERT INTO meal_actions (user_id, client_id, meal_id, action, occurred_at) VALUES ($1, $2, $3, $4, $5);

-- name: MealStatsInRange :many
SELECT m.date, count(*)::int AS planned,
       count(*) FILTER (WHERE m.status = 'completed')::int AS completed,
       count(*) FILTER (WHERE m.status = 'skipped')::int AS skipped
FROM meals m JOIN meal_plans p ON p.id = m.plan_id
WHERE m.user_id = $1 AND p.status IN ('active', 'archived', 'needs_revalidation') AND p.activated_at IS NOT NULL
  AND m.date BETWEEN sqlc.arg('from_date') AND sqlc.arg('to_date')
GROUP BY m.date ORDER BY m.date;

-- name: ShiftPlanDates :exec
-- Moves a plan (and its meals) so it starts on a new date, keeping the day pattern.
WITH shifted AS (
    UPDATE meal_plans mp
    SET start_date = mp.start_date + sqlc.arg('days')::int, end_date = mp.end_date + sqlc.arg('days')::int, updated_at = now()
    WHERE mp.id = sqlc.arg('plan_id') AND mp.user_id = sqlc.arg('user_id')
    RETURNING mp.id AS shifted_id
)
UPDATE meals m SET date = m.date + sqlc.arg('days')::int, updated_at = now()
WHERE m.plan_id IN (SELECT shifted_id FROM shifted);

-- name: RestorePlanStatus :one
-- Clears a needs_revalidation flag. A plan that was active goes back to active only when no other plan is active.
UPDATE meal_plans mp
SET status = CASE
        WHEN mp.previous_status = 'active' AND EXISTS (
            SELECT 1 FROM meal_plans o WHERE o.user_id = mp.user_id AND o.status = 'active' AND o.id <> mp.id)
        THEN 'archived'
        ELSE coalesce(mp.previous_status, 'draft') END,
    previous_status = NULL, updated_at = now()
WHERE mp.id = $1 AND mp.user_id = $2 AND mp.status = 'needs_revalidation'
RETURNING *;

-- name: GetFlaggedActivePlan :one
SELECT * FROM meal_plans
WHERE user_id = $1 AND status = 'needs_revalidation' AND previous_status = 'active'
ORDER BY updated_at DESC LIMIT 1;

-- name: HydrationTotalBetween :one
SELECT coalesce(sum(amount_ml), 0)::int AS total_ml FROM hydration_entries
WHERE user_id = $1 AND logged_at >= sqlc.arg('from_ts') AND logged_at < sqlc.arg('to_ts');
