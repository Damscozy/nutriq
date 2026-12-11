# Development setup

## Prerequisites

| Tool | Version | Used for |
|---|---|---|
| Docker + Docker Compose v2 | recent | PostgreSQL 16, Redis 7, and optionally the API and worker |
| Go | 1.26+ | API, worker, migrations, tests |
| Node.js | 22 LTS | Expo app |
| make, bash, curl, jq | any | developer commands and the smoke test |
| Xcode / Android Studio, or a phone | — | running the app (a development build, see below) |

## 1. First-time setup

```bash
make setup
```

This creates the three git-ignored env files from their templates and installs Go modules and npm packages. Then edit them:

| File | Set |
|---|---|
| `.env` (root, used by Docker Compose) | `POSTGRES_PASSWORD`, and the same password inside `COMPOSE_DATABASE_URL` |
| `services/api/.env` | `DATABASE_URL` (same password, host `localhost`), and `JWT_SECRET` from `openssl rand -base64 48` |
| `apps/mobile/.env.local` | `EXPO_PUBLIC_API_URL` (see the comments in the file for simulator, emulator and device addresses) |

Everything else has a working development default. Never put real credentials in the `*.example` files.

## 2. Run the backend

**Option A: everything in Docker.**

```bash
make up        # builds the image; starts postgres, redis, api (:8080) and worker; waits until healthy
make logs      # follow api + worker logs (the DEV MAILER prints verification codes here)
make down
```

**Option B: infrastructure in Docker, API on the host** (faster edit-run loop):

```bash
make infra-up  # postgres + redis only, bound to 127.0.0.1
make api       # migrates on start (AUTO_MIGRATE=true) and seeds the dev food catalogue
make worker    # optional, in another terminal
```

Check it:

```bash
curl localhost:8080/health    # {"data":{"status":"ok"}}
curl localhost:8080/ready     # {"data":{"postgres":"ok","redis":"ok"}}
curl localhost:8080/api/v1    # {"data":{"name":"NutriQ API","version":"v1","docs":"/api/docs"}}
open http://localhost:8080/api/docs
```

## 3. Run the app

```bash
make mobile    # npx expo start
```

The app uses native modules that Expo Go doesn't include (notifications, secure storage), so run it in a development build:

```bash
cd apps/mobile
npx expo run:ios            # or: npx expo run:android  (needs Xcode / Android Studio)
# or build in the cloud:   npx eas-cli@latest build --profile development
```

Then sign up. With the DEV MAILER, the verification code is printed in the API log.

## 4. Tests, lint and format

```bash
make test                 # Go unit tests + jest
make lint                 # go vet, gofmt check, tsc --noEmit, expo lint
make fmt                  # gofmt -w
make test-integration TEST_DATABASE_URL=postgres://nutriq:<pw>@localhost:5432/nutriq_test?sslmode=disable
                          # creates a disposable database's schema from scratch: never point it at real data
make check                # contracts + lint + test (what CI runs)
```

End-to-end, against a running API whose log is in a file:

```bash
make api 2>&1 | tee /tmp/api.log     # in one terminal
API_URL=http://localhost:8080/api/v1 API_LOG=/tmp/api.log make smoke
```

## 5. Everyday tasks

| Task | Command |
|---|---|
| New migration | add `services/api/migrations/0000N_name.sql` with Up and Down, then `make migrate` |
| Roll back the last migration | `make migrate-down` |
| Change SQL queries | edit `services/api/internal/database/queries/*.sql`, then `make -C services/api sqlc` |
| Change the API contract | edit `packages/api-contracts/*`, then `make contracts` (see [api-conventions.md](api-conventions.md)) |
| Reset local data | `docker compose down -v` (**deletes the local database volume**) |
| Every command | `make help` |

## Environment variables

Backend variables and their production values are listed in [deployment.md](deployment.md#2-configure). The mobile app reads only `EXPO_PUBLIC_API_URL`. Anything prefixed `EXPO_PUBLIC_` is bundled into the app and is public, so never put secrets there.

## Troubleshooting

- **`make up` fails pulling images:** Docker Hub must be reachable for `golang`, `postgres` and `redis`.
- **`make api` says `JWT_SECRET must be at least 32 bytes`:** set it in `services/api/.env`.
- **App can't reach the API on a phone:** use your computer's LAN IP in `EXPO_PUBLIC_API_URL`, not `localhost`.
- **Expo web gets CORS errors:** add the dev server origin (default `http://localhost:8081`) to `CORS_ALLOWED_ORIGINS`.
