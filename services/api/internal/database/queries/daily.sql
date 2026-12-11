-- name: CreateHydrationEntry :one
INSERT INTO hydration_entries (user_id, client_id, amount_ml, logged_at)
VALUES ($1, $2, $3, $4)
ON CONFLICT (user_id, client_id) DO NOTHING
RETURNING *;

-- name: GetHydrationEntryByClientID :one
SELECT * FROM hydration_entries WHERE user_id = $1 AND client_id = $2;

-- name: DeleteHydrationEntry :execrows
DELETE FROM hydration_entries WHERE id = $1 AND user_id = $2;

-- name: ListHydrationEntries :many
SELECT * FROM hydration_entries
WHERE user_id = $1 AND logged_at >= sqlc.arg('from_ts') AND logged_at < sqlc.arg('to_ts')
ORDER BY logged_at;

-- name: SetHydrationTarget :exec
UPDATE profiles SET hydration_target_ml = $2, updated_at = now() WHERE user_id = $1;

-- name: CreateWeightEntry :one
INSERT INTO body_measurements (user_id, client_id, weight_kg, recorded_at, note)
VALUES ($1, $2, $3, $4, $5)
ON CONFLICT (user_id, client_id) DO NOTHING
RETURNING *;

-- name: GetWeightEntryByClientID :one
SELECT * FROM body_measurements WHERE user_id = $1 AND client_id = $2;

-- name: ListWeightEntries :many
SELECT * FROM body_measurements
WHERE user_id = $1 AND recorded_at >= sqlc.arg('from_ts') AND recorded_at < sqlc.arg('to_ts')
ORDER BY recorded_at;

-- name: LatestWeightBefore :one
SELECT * FROM body_measurements WHERE user_id = $1 AND recorded_at < $2 ORDER BY recorded_at DESC LIMIT 1;

-- name: LatestLoggedWeight :one
SELECT * FROM body_measurements WHERE user_id = $1 AND source = 'log' ORDER BY recorded_at DESC, created_at DESC LIMIT 1;

-- name: DeleteWeightEntry :execrows
DELETE FROM body_measurements WHERE id = $1 AND user_id = $2;

-- name: SetProfileWeight :exec
UPDATE profiles SET weight_kg = $2, updated_at = now() WHERE user_id = $1;

-- name: ListCompletedMealsInRange :many
SELECT m.* FROM meals m JOIN meal_plans p ON p.id = m.plan_id
WHERE m.user_id = $1 AND m.status = 'completed' AND p.activated_at IS NOT NULL
  AND m.date BETWEEN sqlc.arg('from_date') AND sqlc.arg('to_date');

-- name: GetReminderSettings :one
SELECT * FROM reminder_settings WHERE user_id = $1;

-- name: UpsertReminderSettings :one
INSERT INTO reminder_settings (user_id, settings) VALUES ($1, $2)
ON CONFLICT (user_id) DO UPDATE SET settings = EXCLUDED.settings, updated_at = now()
RETURNING *;

-- name: UpsertDevice :exec
INSERT INTO devices (push_token, user_id, platform, timezone) VALUES ($1, $2, $3, $4)
ON CONFLICT (push_token) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform,
    timezone = EXCLUDED.timezone, updated_at = now();

-- name: DeleteDevice :exec
DELETE FROM devices WHERE push_token = $1 AND user_id = $2;

-- name: RecordBodyMeasurement :one
INSERT INTO body_measurements (user_id, client_id, weight_kg, height_cm, target_weight_kg, recorded_at, source)
VALUES ($1, gen_random_uuid(), $2, $3, $4, now(), $5)
RETURNING *;
