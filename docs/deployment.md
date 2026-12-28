# Deploying NutriQ

This guide covers a production deployment of the Go API and worker, and release builds of the Expo app. For a local setup, see the [README](../README.md#run-locally).

## Cloudflare and Neon (current setup)

The API runs as one Cloudflare Container behind a Worker (`services/api/cloudflare`), with Postgres on Neon (project `nutriq`, Frankfurt). `REDIS_URL=none` means no Redis: the single API process keeps rate limits in memory and also runs the worker's jobs. Never run a second instance in this mode.

Deploy from `main` with Docker running, signed in with `npx wrangler login`:

```bash
make deploy
curl https://nutriq-api.oainbloom27.workers.dev/ready
```

- **Migrations** run when the new container starts. Food catalogue changes don't: run `DATABASE_URL=… go run ./cmd/seed` from `services/api`. It is safe to repeat and takes about 10 minutes from Nigeria.
- **Deploys:** merging a pull request into `main` deploys. If no run started, or after a direct push, use GitHub > Actions > NutriQ CI > Run workflow on `main`.
- **Sleep:** the API stops after 10 quiet minutes, so Neon can sleep too. The next request takes about 5 seconds. Neon's free plan allows 100 compute hours a month, about 400 hours awake at 0.25 CU; when they run out the database stops until the next month.
- **Capacity:** measured on a local copy with 20,000 users and 1.2 million meals, with the API and Postgres each held to a quarter of a CPU as in this setup: 9 app opens a second (about 110 requests) with 95% answered within 0.9 s. Ten people signing in at the same moment still wait up to 13 s, because each password check is deliberately heavy; other requests stay fast meanwhile. For more, raise `instance_type` in `wrangler.jsonc` first, then Neon's compute.
- **Settings** are in `wrangler.jsonc`. Secrets are set from `services/api/cloudflare` with `npx wrangler secret put NAME`; the running API restarts with the new value on the next request.
- **Landing page:** the same two build `apps/landing` into `cloudflare/public`, so it is served at `/`. Store links: [landing-page.md](landing-page.md).
- **Admin dashboard:** `make deploy` and the deploy job in CI build it into `cloudflare/public/admin`, so it is served at `/admin/`. Setup: [admin-dashboard.md](admin-dashboard.md).
- **Email** goes through Ensend (`MAIL_DRIVER=ensend`). Set the key with `npx wrangler secret put ENSEND_API_KEY`: use a **live** secret from Ensend under Project > Credentials, because sandbox secrets don't deliver. `MAIL_FROM` must be one of the project's identities in Ensend.
- **Email pictures and links** are static files of the Worker (`cloudflare/public`). If the API moves to another address, change `host` in `internal/notifications/email/email.go` and `PASSWORD_RESET_URL` and `ADMIN_URL` in `wrangler.jsonc`.
- **Logs** are in the Cloudflare dashboard under Workers & Pages > Containers > `nutriq-api-apicontainer` > Logs. Look for `ensend:` if an email doesn't arrive.

The rest of this guide covers any other host.

## What runs where

| Component | Runs as | Notes |
|---|---|---|
| API | `services/api/Dockerfile` image, entrypoint `/usr/local/bin/api` | Stateless. Run 2+ replicas behind a TLS-terminating load balancer. |
| Worker | Same image, entrypoint `/usr/local/bin/worker` | Run **one** replica. It does periodic cleanup (expired refresh tokens and codes). |
| Seeder | Same image, `/usr/local/bin/seed` | Run once per environment to load the food catalogue. |
| Migrator | Same image, `/usr/local/bin/migrate up\|down\|version` | Optional release step when `AUTO_MIGRATE=false`; `down` rolls back one migration. |
| PostgreSQL 16 | Managed service recommended | Use TLS (`sslmode=require` or `verify-full`). Enable daily backups and point-in-time recovery. |
| Redis 7 | Managed service recommended | Used for rate limiting. Data loss there is harmless. |
| Mobile app | EAS Build / EAS Submit | Holds no secrets. It talks only to the API. |

OpenAI is called **only** from the API. Neither the app nor its build ever sees the key.

## 1. Build the image

```bash
docker build -t registry.example.com/nutriq-api:$(git rev-parse --short HEAD) services/api
docker push registry.example.com/nutriq-api:$(git rev-parse --short HEAD)
```

The image is distroless and runs as a non-root user. It contains the `api`, `worker` and `seed` binaries.

## 2. Configure

Set these as secrets in your platform (never in the image or the repository):

| Variable | Production value |
|---|---|
| `APP_ENV` | `production` (startup fails if `MAIL_DRIVER=log`) |
| `HTTP_ADDR` | `:8080` |
| `DATABASE_URL` | `postgres://user:pass@host:5432/nutriq?sslmode=verify-full` |
| `REDIS_URL` | `rediss://…` for TLS |
| `JWT_SECRET` | 48+ random bytes: `openssl rand -base64 48`. Rotating it signs everyone out. |
| `REFRESH_REUSE_GRACE` | default `1m`; how long a used refresh token still works after a lost reply |
| `ACCESS_TOKEN_TTL` / `REFRESH_TOKEN_TTL` | defaults `15m` / `720h` |
| `BCRYPT_COST` | `12` (4–15) |
| `AUTO_MIGRATE` | `true` runs migrations on API start. To run them as a separate release step, set it to `false` on all but one instance. |
| `LOG_LEVEL` | `info` |
| `CORS_ALLOWED_ORIGINS` | Exact browser origins (comma-separated) if you serve a web client; leave empty for mobile-only |
| `TRUST_PROXY_HEADERS` | `true` **only** behind a proxy that overwrites `X-Forwarded-For`; rate limiting relies on it |
| `MAIL_DRIVER` | `ensend` or `smtp` |
| `ENSEND_API_KEY` | A live project secret from Ensend, for `MAIL_DRIVER=ensend`. Also needs `MAIL_FROM`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `MAIL_FROM` | Your transactional email provider. Quote `MAIL_FROM` in `.env` files: `MAIL_FROM="NutriQ <no-reply@yourdomain>"` |
| `OPENAI_API_KEY` | Optional. Without it, the assistant, AI planning and AI insights return `503 AI_NOT_CONFIGURED`. |
| `OPENAI_MODEL`, `OPENAI_BASE_URL` | defaults `gpt-4.1-mini`, `https://api.openai.com/v1` |
| `EXPO_PUSH_ACCESS_TOKEN` | Only if "enhanced push security" is on in the Expo account (see [messages.md](messages.md)) |

## 3. First release

1. Create the database and a dedicated role that owns it.
2. Deploy the API. It applies the embedded migrations on start (`AUTO_MIGRATE=true`).
3. Run the seeder once:
   ```bash
   docker run --rm --env-file prod.env registry.example.com/nutriq-api:<tag> /usr/local/bin/seed
   ```
   - Seed rows are marked `unverified` (transcribed from USDA FoodData Central) or `estimated` (recipe estimates). The app shows that status.
   - Replace them with a verified, machine-imported dataset before you make nutrition claims.
4. Deploy one worker.
5. Point health checks at `GET /health` (liveness) and `GET /ready` (checks Postgres and Redis). Inside the container, `/usr/local/bin/api healthcheck` probes `/ready` without needing a shell.
6. Run the smoke test (below) against a **staging** deployment that uses the DEV MAILER. It can't read codes from real email.

Later releases: build, push, then roll the API and the worker. Migrations run before the new code serves traffic and must stay compatible with the previous release (see [database-design.md](database-design.md#migrations)). Roll back a bad migration with `migrate down`.

## 4. Verify a deployment

`infrastructure/scripts/smoke.sh` walks the main journey against a live API, as a throwaway user that it deletes at the end:

- sign-up, email verification, refresh-token rotation and reuse rejection
- onboarding, plan generation, review and activation
- completing a meal, water and weight logs (idempotent replays)
- progress summary, reminder settings, data export and account deletion

It needs the API log, because it reads verification codes from the DEV MAILER:

```bash
API_URL=https://staging.example.com/api/v1 API_LOG=/path/to/api.log ./infrastructure/scripts/smoke.sh
```

## 5. Mobile release

1. The app is linked to its EAS project by `EAS_PROJECT_ID` in `apps/mobile/app.config.ts`. Sign in with `npx eas-cli@latest login`.
2. For each EAS environment (`development`, `preview`, `production`), set `EXPO_PUBLIC_API_URL`, for example `https://api.example.com/api/v1`. It is the only configuration the app needs, and it is public by design.
3. Build and submit:
   ```bash
   npx eas-cli@latest build --profile production --platform all
   npx eas-cli@latest submit --profile production
   ```
4. Notifications:
   - Meal and water reminders are scheduled **on the device**, so they need no server setup.
   - Android 13+ asks for notification permission. Exact alarms (`SCHEDULE_EXACT_ALARM`) are declared in `app.config.ts`.
   - Messages from the dashboard need Firebase (Android) and an Apple key (iPhone): see [messages.md](messages.md).
   - Push tokens are registered with the API only when the app runs on a physical device.

### Over-the-air updates

`make ota` sends the current app code and pictures to every installed app on the `production` channel, without a new
APK. The app looks for it on every start, when someone returns after an hour, and from Profile > App updates. It is used
after a restart, which the person chooses on Home or in Profile.

- An app receives an update only if both were made from the same native parts. New packages, plugins, app icons and
  permissions need a new APK or store release. `apps/mobile/fingerprint.config.js` decides this, so commit before you build.
- `make apk` needs the release key from `make android-key` ([mobile-security.md](mobile-security.md)). It builds the `prod` flavor for the `production` channel: `apps/mobile/android/app/build/outputs/apk/prod/release/app-prod-release.apk`.
- `make apk-dev` builds the `dev` flavor for the `development` channel: `…/apk/dev/release/app-dev-release.apk`. It installs
  beside the real app as NutriQ (Dev). It uses the live server unless you pass `API_URL`. To try an update first, install it
  and run `make ota-dev`.
- An APK made before this section was added cannot receive updates. Install a newer one once.

## Security and privacy checklist

- [ ] HTTPS only. Turn on HSTS at the load balancer.
- [ ] Database and Redis are not reachable from the internet. TLS is on.
- [ ] Secrets live in a secret manager. `.env` files are never committed (`.gitignore` covers them).
- [ ] `APP_ENV=production` and email (Ensend or SMTP) are configured. The DEV MAILER refuses to run in production.
- [ ] Logs contain no personal data. Request logs record IDs, status and latency, not bodies or emails. The DEV MAILER is the only exception and is blocked in production.
- [ ] Backups are encrypted, and restores are tested.
- [ ] NDPA:
  - Users can export everything (`GET /me/export`, "Download my data" in the app) and delete their account (`DELETE /me`, with a password).
  - Deletion cascades to plans, logs and conversations.
  - The [Privacy Policy](landing-page.md#terms-and-privacy-policy) at `/privacy` names every company that handles data, OpenAI included. Update it when one changes.

## Known gaps

- **Automatic pushes are not built yet**, such as a plan flagged for review or a weekly summary (ADR-006). The dashboard sends notifications by hand ([messages.md](messages.md)). Local reminders don't depend on either.
- **Nutrition data** in the seed catalogue is unverified (see step 3).
- **OpenAI** behaviour has been tested only with a scripted model. Test against your key in staging before launch.
