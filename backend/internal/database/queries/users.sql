-- name: CreateUser :one
INSERT INTO users (email, password_hash, first_name)
VALUES ($1, $2, $3)
RETURNING *;

-- name: GetUserByID :one
SELECT * FROM users WHERE id = $1;

-- name: GetUserByEmail :one
SELECT * FROM users WHERE email = $1;

-- name: SetEmailVerified :one
UPDATE users SET email_verified = true, updated_at = now() WHERE id = $1 RETURNING *;

-- name: SetPasswordHash :exec
UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1;

-- name: SetOnboardingCompleted :one
UPDATE users SET onboarding_completed = true, first_name = $2, updated_at = now() WHERE id = $1 RETURNING *;

-- name: UpdateUserFirstName :exec
UPDATE users SET first_name = $2, updated_at = now() WHERE id = $1;

-- name: DeleteUser :exec
DELETE FROM users WHERE id = $1;

-- name: EnsureSubscription :exec
INSERT INTO subscriptions (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING;

-- name: GetSubscription :one
SELECT * FROM subscriptions WHERE user_id = $1;
