# ADR-002: Authentication & sessions

**Status:** Accepted

## Decision
- Passwords hashed with **bcrypt** (cost 12). Constant-time comparison; login errors never reveal whether the email exists.
- **Access token:** JWT HS256, 15-minute lifetime, secret from `JWT_SECRET` (≥ 32 bytes, required at boot).
- **Refresh token:** 256-bit random opaque token, 30-day lifetime, stored as SHA-256 hash in `refresh_tokens`
  with a `family_id` (session). Each refresh marks the old token `rotated_at` and issues a new one in the same family.
  Presenting an already-rotated token is treated as theft: the whole family is revoked. For `REFRESH_REUSE_GRACE` (1 minute) after its first use it still works, because a phone
  that lost the reply only has the old token.
- Email verification uses 6-digit codes (hashed, 15-minute expiry, 5 attempts).
- **Password reset (Phase 2)** emails a link `PASSWORD_RESET_URL?token=…` with a 256-bit random token stored as a
  SHA-256 hash in `password_reset_tokens` (default 30-minute expiry, single use, earlier tokens invalidated). A reset
  revokes every session. `forgot-password` always answers 202 so it never reveals whether an account exists.
- **Registration (Phase 2)** requires full name, password confirmation and acceptance of the Terms and Privacy Policy;
  the accepted versions are recorded in `user_consents`. The password policy is configurable (`PASSWORD_*`) and
  published at `GET /auth/config` so the app shows the same rules. `register` still answers `409 EMAIL_TAKEN` for a
  duplicate email: a deliberate usability trade-off, limited by the per-IP rate limit. Login never reveals it.
- **Account status:** `active`, `suspended` or `deactivated`. `deactivated` means the person paused it
  (`POST /me/pause`); signing in makes it active again. A suspended account cannot sign in, refresh or use the API.
- **Logout everywhere:** `POST /auth/logout-all` revokes every refresh-token family for the user.
- `Mailer` interface with `ensend` and `smtp` (production) and `log` (development, prints codes to the server log, labelled `DEV MAILER`) drivers.
- **Google sign-in (Phase 2):** the app obtains a Google ID token with the native SDK and sends it to
  `POST /auth/google`. The backend verifies the RS256 signature against Google's JWKS (cached, refreshed on an unknown
  key at most once a minute), the issuer, the audience (`GOOGLE_CLIENT_IDS`) and expiry. Linking rules: a known Google
  `sub` signs in to its linked user; otherwise a user with the same email is linked only if Google reports the email
  verified (an unverified local account loses its password and sessions, so whoever registered it first cannot keep
  access); otherwise a new user is created, which requires Terms acceptance. Identities live in `user_auth_identities`.

## Mobile
Tokens live only in **expo-secure-store** (Keychain / Keystore). The API client performs a single-flight refresh on
`401 TOKEN_EXPIRED`, retries the original request once, and signs the user out if refresh fails. It also refreshes a minute before the token ends and on return to the app.
On launch the session store restores tokens from SecureStore, calls `GET /me` (showing a loading screen meanwhile),
and routes to auth → verify-email → onboarding → tabs accordingly. Never AsyncStorage for tokens.

**Biometric sign-in** stores no password. Signing out keeps the refresh token on the phone, without revoking it, and the
app uses it only after a biometric check. "Sign out of all devices", a new password, pausing and deleting all end it.
The optional app lock covers the app until the same check passes. Both are per user and off until the person turns them on.
