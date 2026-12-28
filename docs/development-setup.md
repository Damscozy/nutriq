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

This creates the three git-ignored env files from their templates, with a random local database password (the same one in the root `.env` and in `DATABASE_URL` in `services/api/.env`) and a random `JWT_SECRET`, and installs Go modules and npm packages. Set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env.local` for your simulator, emulator or device.

Everything else has a working development default. Never put real credentials in the `*.example` files.

## 2. Run the backend

```bash
make run       # postgres + redis in Docker, then the API (:8080) and worker on the host; Ctrl-C stops both
```

To sign in without going through email verification, create a verified test account while the database is up. It prints a readable password; run it again to reset the password:

```bash
make test-user                       # tester@nutriq.local
make test-user EMAIL=ada@example.com
```

`make run` frees port 8080 first (it stops a Docker API container or an old host process). The API migrates on start (`AUTO_MIGRATE=true`) and seeds the dev food catalogue. Verification codes and reset links print in the same terminal.

Other ways to run it:

```bash
make api       # only the API on the host
make up        # everything in Docker; make logs to follow, make down to stop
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
npm run ios                 # or: npm run android  (needs Xcode / Android Studio)
# or build in the cloud:   npx eas-cli@latest build --profile development
```

Then create an account. With the DEV MAILER, the verification code and password-reset links are printed in the API log. A reset link looks like `nutriq://reset-password?token=…`: open it on the device, or paste it into the app's reset screen.

The web build (`npx expo start --web`) works for most screens and is what the screenshots in pull requests use. Google sign-in, notifications and secure storage need a native build.

### Google sign-in (optional)

Google sign-in uses `@react-native-google-signin/google-signin`, which needs a development or store build (not Expo Go, not web). Without the settings below the app shows the Google button disabled with an explanation, and `POST /auth/google` answers `503 NOT_CONFIGURED`.

1. In Google Cloud Console, create OAuth clients: a **Web application** client (its ID is the token audience), an **iOS** client and an **Android** client (package `com.nutriq.app` plus your signing certificate's SHA-1).
2. Backend `services/api/.env`: `GOOGLE_CLIENT_IDS=<web client id>` (comma-separate several, e.g. the iOS client ID too).
3. App `apps/mobile/.env.local`: `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<web client id>`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=<ios client id>` and `GOOGLE_IOS_URL_SCHEME=<reversed ios client id>`, then rebuild the development build.

The app only forwards Google's ID token. The backend verifies its signature against Google's published keys, the issuer, the audience and the expiry before it trusts the email, and links a Google account to an existing email account only when Google says that email is verified.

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
| Grant catalogue admin rights | `cd services/api && go run ./cmd/admin grant-role -email you@example.com -role nutrition_data_manager` (or `admin`, `user`) |
| Refresh USDA nutrient values | download the [FDC SR Legacy JSON](https://fdc.nal.usda.gov/download-datasets) (CC0), then `cd services/api && go run ./cmd/fdc-extract -in FoodData_Central_sr_legacy_food_json_2018-04.json` (rewrites `internal/foods/seeddata/fdc_sr_legacy.json` for the NDB numbers the seed uses) and `go run ./cmd/seed` |
| Every command | `make help` |

## Environment variables

Backend variables and their production values are listed in [deployment.md](deployment.md#2-configure). The mobile app reads `EXPO_PUBLIC_API_URL` and, optionally, the Google client IDs above and `EXPO_PUBLIC_TERMS_URL` / `EXPO_PUBLIC_PRIVACY_URL` (they replace the pages beside the API, which need an https address). Anything prefixed `EXPO_PUBLIC_` is bundled into the app and is public, so never put secrets there.

## Troubleshooting

- **`make up` fails pulling images:** Docker Hub must be reachable for `golang`, `postgres` and `redis`.
- **`make api` says `JWT_SECRET must be at least 32 bytes`:** set it in `services/api/.env`.
- **App can't reach the API on a phone:** use your computer's LAN IP in `EXPO_PUBLIC_API_URL`, not `localhost`.
- **Expo web gets CORS errors:** add the dev server origin (default `http://localhost:8081`) to `CORS_ALLOWED_ORIGINS`.
