# ADR-002: Authentication & sessions

**Status:** Accepted

## Decision
- Passwords hashed with **bcrypt** (cost 12). Constant-time comparison; login errors never reveal whether the email exists.
- **Access token:** JWT HS256, 15-minute lifetime, secret from `JWT_SECRET` (≥ 32 bytes, required at boot).
- **Refresh token:** 256-bit random opaque token, 30-day lifetime, stored as SHA-256 hash in `refresh_tokens`
  with a `family_id` (session). Each refresh marks the old token `rotated_at` and issues a new one in the same family.
  Presenting an already-rotated token is treated as theft: the whole family is revoked.
- Email verification and password reset use 6-digit codes (hashed, 15-minute expiry, 5 attempts).
  Password reset revokes all sessions.
- `Mailer` interface with `smtp` (production) and `log` (development, prints codes to the server log, labelled `DEV MAILER`) drivers.
- Social sign-in: `users.auth_provider` + `user_identities` table and reserved `POST /auth/oauth/{provider}` (501 today)
  so Google/Apple can be added without schema changes.

## Mobile
Tokens live only in **expo-secure-store** (Keychain / Keystore). The API client performs a single-flight refresh on
`401 TOKEN_EXPIRED`, retries the original request once, and signs the user out if refresh fails.
On launch the session store restores tokens from SecureStore, calls `GET /me`, and routes to
auth → verify-email → onboarding → tabs accordingly.
