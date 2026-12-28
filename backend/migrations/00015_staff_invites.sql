-- +goose Up
-- Staff invites (docs/admin-dashboard.md). While temp_password_expires_at is set, password_hash is a temporary password:
-- it opens no session, and only lets its owner choose their own password with a code sent to their email.
ALTER TABLE users ADD COLUMN temp_password_expires_at timestamptz;

ALTER TABLE auth_codes DROP CONSTRAINT auth_codes_purpose_check;
ALTER TABLE auth_codes ADD CONSTRAINT auth_codes_purpose_check CHECK (purpose IN ('verify_email', 'reset_password', 'first_password'));

-- +goose Down
DELETE FROM auth_codes WHERE purpose = 'first_password';
ALTER TABLE auth_codes DROP CONSTRAINT auth_codes_purpose_check;
ALTER TABLE auth_codes ADD CONSTRAINT auth_codes_purpose_check CHECK (purpose IN ('verify_email', 'reset_password'));
-- Without the column a temporary password would work as an ordinary one.
UPDATE users SET password_hash = NULL WHERE temp_password_expires_at IS NOT NULL;
ALTER TABLE users DROP COLUMN temp_password_expires_at;
