-- name: CreateUser :one
INSERT INTO users (email, password_hash, full_name, first_name, auth_provider, email_verified, email_verified_at)
VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $6 THEN now() END)
RETURNING *;

-- name: GetUserByID :one
SELECT * FROM users WHERE id = $1;

-- name: GetUserByEmail :one
SELECT * FROM users WHERE email = $1;

-- name: SetEmailVerified :one
UPDATE users SET email_verified = true, email_verified_at = COALESCE(email_verified_at, now()), updated_at = now()
WHERE id = $1 RETURNING *;

-- name: SetPasswordHash :exec
-- The person's own password, so it also ends a temporary one.
UPDATE users SET password_hash = $2, temp_password_expires_at = NULL, updated_at = now() WHERE id = $1;

-- name: SetTemporaryPassword :exec
UPDATE users SET password_hash = $2, temp_password_expires_at = $3, updated_at = now() WHERE id = $1;

-- name: SetUserStatus :one
UPDATE users SET status = $2, updated_at = now() WHERE id = $1 RETURNING *;

-- name: SetOnboardingCompleted :one
UPDATE users SET onboarding_completed = true, updated_at = now() WHERE id = $1 RETURNING *;

-- name: UpdateUserName :exec
UPDATE users SET full_name = $2, first_name = $3, updated_at = now() WHERE id = $1;

-- name: DeleteUser :exec
DELETE FROM users WHERE id = $1;

-- name: EnsureSubscription :exec
INSERT INTO subscriptions (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING;

-- name: GetSubscription :one
SELECT * FROM subscriptions WHERE user_id = $1;
