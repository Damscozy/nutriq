-- name: CreateRefreshToken :one
INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
VALUES ($1, $2, $3, $4)
RETURNING *;

-- name: GetRefreshTokenByHashForUpdate :one
SELECT * FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE;

-- name: MarkRefreshTokenRotated :exec
UPDATE refresh_tokens SET rotated_at = now() WHERE id = $1;

-- name: RevokeRefreshFamily :exec
UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL;

-- name: RevokeAllUserRefreshTokens :exec
UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL;

-- name: GetSession :one
-- The state of the account behind an access token, and whether the session it was issued for is still open.
SELECT u.status, u.email_verified, EXISTS (
    SELECT 1 FROM refresh_tokens t
    WHERE t.family_id = $2 AND t.user_id = u.id AND t.revoked_at IS NULL AND t.expires_at > now()
) AS active
FROM users u WHERE u.id = $1;

-- name: DeleteExpiredRefreshTokens :execrows
DELETE FROM refresh_tokens WHERE expires_at < now() - interval '7 days';

-- name: InvalidateAuthCodes :exec
UPDATE auth_codes SET consumed_at = now() WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL;

-- name: CreateAuthCode :one
INSERT INTO auth_codes (user_id, purpose, code_hash, expires_at)
VALUES ($1, $2, $3, $4)
RETURNING *;

-- name: GetLatestAuthCodeForUpdate :one
SELECT * FROM auth_codes
WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL
ORDER BY created_at DESC
LIMIT 1
FOR UPDATE;

-- name: IncrementAuthCodeAttempts :exec
UPDATE auth_codes SET attempts = attempts + 1 WHERE id = $1;

-- name: ConsumeAuthCode :exec
UPDATE auth_codes SET consumed_at = now() WHERE id = $1;

-- name: DeleteStaleAuthCodes :execrows
DELETE FROM auth_codes WHERE expires_at < now() - interval '1 day';

-- name: GetAuthIdentity :one
SELECT * FROM user_auth_identities WHERE provider = $1 AND provider_subject = $2;

-- name: CreateAuthIdentity :one
INSERT INTO user_auth_identities (user_id, provider, provider_subject, email)
VALUES ($1, $2, $3, $4)
RETURNING *;

-- name: RecordConsent :exec
INSERT INTO user_consents (user_id, document, version, source) VALUES ($1, $2, $3, $4);

-- name: InvalidatePasswordResetTokens :exec
UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL;

-- name: CreatePasswordResetToken :exec
INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3);

-- name: GetPasswordResetTokenForUpdate :one
SELECT * FROM password_reset_tokens WHERE token_hash = $1 FOR UPDATE;

-- name: UsePasswordResetToken :exec
UPDATE password_reset_tokens SET used_at = now() WHERE id = $1;

-- name: DeleteStalePasswordResetTokens :execrows
DELETE FROM password_reset_tokens WHERE expires_at < now() - interval '1 day';
