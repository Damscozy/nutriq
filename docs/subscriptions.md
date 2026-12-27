# Subscriptions (Phase 12)

NutriQ sells **Plus** and **Premium** as auto-renewing in-app subscriptions through the App Store and Google Play,
using RevenueCat. Design decisions are in [ADR-008](adr/ADR-008-subscriptions-revenuecat.md). The backend decides what
a user can access; the app only displays it.

## How a purchase flows
1. The app signs in to RevenueCat with the NutriQ user id (`Purchases.configure` / `logIn`).
2. The paywall loads plans from `GET /subscriptions/offerings` and prices from the store (`Purchases.getOfferings`),
   matched by store product id. Trials are shown only when the store confirms eligibility.
3. `Purchases.purchasePackage` runs the native store sheet.
4. The app calls `POST /subscriptions/sync` (no body). The server reads the user from RevenueCat's REST API and updates
   the subscription. In parallel RevenueCat sends a webhook, which does the same.
5. Only when the server reports the tier does the app show the success screen. Until then it shows "Confirming your
   purchase" and blocks a second purchase.

## Plans, products and entitlements

| NutriQ plan | Tier | iOS product id | Google Play product (subscription:base plan) | RevenueCat entitlement | RevenueCat package |
|---|---|---|---|---|---|
| `plus_monthly` | plus | `nutriq_plus_monthly` | `nutriq_plus:monthly` | `plus` | `plus_monthly` |
| `plus_yearly` | plus | `nutriq_plus_yearly` | `nutriq_plus:yearly` | `plus` | `plus_yearly` |
| `premium_monthly` | premium | `nutriq_premium_monthly` | `nutriq_premium:monthly` | `premium` | `premium_monthly` |
| `premium_yearly` (recommended) | premium | `nutriq_premium_yearly` | `nutriq_premium:yearly` | `premium` | `premium_yearly` |

These ids are seeded by migration `00005_subscriptions.sql`. To use different ids, update `subscription_plans`
rather than the code. Prices are never stored: set them in App Store Connect and Play Console.

| Feature (entitlement code) | Free | Plus | Premium | Enforced at |
|---|---|---|---|---|
| AI assistant (`ai_chat`) | 5 messages / 24 h | 30 / 24 h | 100 / 24 h | sending an assistant message (429 `AI_LIMIT_REACHED`) |
| Monthly and AI-built plans (`advanced_meal_plans`) | – | ✓ | ✓ | monthly or AI plan generation, AI meal swaps, the assistant's plan tools |
| AI nutrition insights (`nutrition_insights`) | – | ✓ | ✓ | `POST /progress/insights` |
| Monthly progress reports (`advanced_progress_reports`) | – | – | ✓ | `GET /progress/summary?period=month` |

Free keeps the rule-based daily and weekly planner, food search, tracking and weekly progress. AI features are hidden
from the paywall when the server has no OpenAI key.

## When the paywall opens
Locked features and Profile open it on request. It also opens by itself over Home once a free account is **3 days** old,
and then at most once every 3 days (`useAutoPaywall`). It can always be closed; Free keeps working.

To test it without waiting, set `EXPO_PUBLIC_PAYWALL_AFTER_DAYS=0` in `apps/mobile/.env.local` and rebuild the app, or
move a local account's sign-up date back: `UPDATE users SET created_at = now() - interval '3 days' WHERE email = '…';`.
Sign out and in again to see it a second time inside the 3 day gap.

## Environment variables

API (`services/api/.env`, server only):

| Variable | Purpose |
|---|---|
| `REVENUECAT_SECRET_API_KEY` | RevenueCat secret API key (v1). Enables sync/restore and webhook reconciliation. Never put it in the app. |
| `REVENUECAT_API_URL` | Defaults to `https://api.revenuecat.com/v1`. |
| `REVENUECAT_WEBHOOK_AUTH` | The Authorization header value configured on the RevenueCat webhook (16+ random characters). |
| `REVENUECAT_WEBHOOK_SIGNING_SECRET` | Optional HMAC signing secret (`X-RevenueCat-Webhook-Signature`). |
| `REVENUECAT_ACCEPT_SANDBOX` | `true` (default) applies sandbox purchases. Keep it on: App Review uses sandbox. |
| `REVENUECAT_WEBHOOK_MAX_SKEW` | Accepted signature age, default `5m`. |

Mobile (`apps/mobile/.env.local` or EAS environment variables): `EXPO_PUBLIC_REVENUECAT_IOS_KEY` and
`EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` (public app-specific SDK keys, safe to ship), `EXPO_PUBLIC_PAYWALL_AFTER_DAYS`, plus `EXPO_PUBLIC_TERMS_URL`,
`EXPO_PUBLIC_PRIVACY_URL` and `EXPO_PUBLIC_SUBSCRIPTION_TERMS_URL` for the paywall's legal links (required by both stores).

With no webhook secret and no secret key, the API refuses webhooks (503), reports `purchases_enabled: false`, and the
app shows "Purchases unavailable" instead of selling.

## Store setup

### App Store Connect
1. Agreements, Tax and Banking: accept the Paid Apps agreement.
2. App → Subscriptions → create one subscription group "NutriQ" containing all four products (so upgrades and
   downgrades replace each other). Rank Premium above Plus.
3. Create the four auto-renewable products with the ids above, prices, localisations and a review screenshot.
4. Optional: add an introductory offer (free trial) to any product. The app shows it only to eligible users.
5. Users and Access → Integrations → In-App Purchase: create an In-App Purchase key and upload it to RevenueCat.
   Also add the App Store Connect API key and App-Specific Shared Secret in RevenueCat if prompted.
6. App Store Server Notifications: set the URL RevenueCat gives you (Production and Sandbox).
7. Sandbox testers: Users and Access → Sandbox → add testers.

### Google Play Console
1. Upload a build with the RevenueCat SDK to an internal testing track (Billing products need an uploaded app).
2. Monetise → Products → Subscriptions: create `nutriq_plus` and `nutriq_premium`, each with base plans `monthly` and
   `yearly` (auto-renewing), prices and optional free-trial offers.
3. Create a Google Cloud service account with the Play Developer API, grant it financial access in Play Console, and
   upload its JSON key to RevenueCat.
4. Set up Real-time developer notifications (Pub/Sub topic) as RevenueCat's Google Play guide describes.
5. Add license testers (Setup → License testing).

### RevenueCat
1. Create a project with an iOS app (bundle id `com.nutriq.app`) and an Android app (package `com.nutriq.app`).
2. Products: import the four iOS products and the four Play base plans.
3. Entitlements: `plus` (attach both Plus products) and `premium` (attach both Premium products).
4. Offerings: a `default` offering with packages `plus_monthly`, `plus_yearly`, `premium_monthly`, `premium_yearly`.
5. API keys: copy the iOS and Android public keys into the app env; create a **secret** v1 key for the API.
6. Integrations → Webhooks: URL `https://<api-host>/api/v1/webhooks/revenuecat`, Authorization header value =
   `REVENUECAT_WEBHOOK_AUTH`, environment "Both". Use "Send test event": the API stores TEST events and answers
   `{"status":"ignored"}`.

## Building the app with purchases
Purchases need native code, so they run only in a development or release build, never in Expo Go or on the web.
Generate the native projects (`npx expo prebuild`, run once after adding the dependency), then build and launch
natively: Xcode / `xcodebuild` plus `xcrun simctl` for iOS, Gradle (`./gradlew installDebug`) for Android. EAS builds
(`eas build --profile development`) also work. StoreKit purchases on the iOS simulator need a StoreKit configuration
file or a sandbox account; Play Billing needs a real device or an emulator with Google Play signed in to a license tester.

## Webhooks
- `POST /api/v1/webhooks/revenuecat` is public but authenticated (Authorization value and/or HMAC). Missing or wrong
  credentials → 401. Unconfigured → 503 (events are never accepted silently).
- Each event is stored in `subscription_webhook_events` once (unique event id) and then processed. Duplicate deliveries
  answer `duplicate`. Unknown users, unmapped products, sandbox events when disabled and unused event types are stored
  as `ignored`. Processing errors are stored as `failed`, acknowledged with 200, and retried every minute by the worker.
- Handled types: INITIAL_PURCHASE, RENEWAL, CANCELLATION (refunds are CANCELLATION with `CUSTOMER_SUPPORT`),
  UNCANCELLATION, NON_RENEWING_PURCHASE, SUBSCRIPTION_PAUSED, EXPIRATION, BILLING_ISSUE, PRODUCT_CHANGE,
  SUBSCRIPTION_EXTENDED, TRANSFER, REFUND_REVERSED, TEMPORARY_ENTITLEMENT_GRANT.
- Every change is audited in `subscription_history`; billable events are kept in `subscription_transactions`.

## Lifecycle states
`active`, `trialing`, `cancelled` (auto-renew off, access until `expires_at`), `grace_period` (renewal failed, store
grace keeps access), `billing_issue` (renewal failed, access ends at `expires_at`), `expired`, `revoked` (refunded).
Paid access requires one of the first five and an unexpired period or grace period.

## Sandbox testing (not yet run)
No RevenueCat project or store accounts were available when this was built, so **no sandbox purchase has been run**.
Checklist once the accounts exist:
1. iOS sandbox: buy each plan, check the success screen appears only after `/subscriptions/status` shows the tier.
2. Cancel in Settings → App Store → Sandbox, wait for expiry (sandbox renewals are minutes), check `expired`.
3. Trial: use a fresh sandbox tester; the paywall should show the trial; a used tester should not.
4. Restore: delete and reinstall, sign in, tap Restore purchases.
5. Ask to Buy / pending: the paywall shows "Payment pending" and does not unlock.
6. Billing retry: enable "Billing problem" for the sandbox tester, check `grace_period` or `billing_issue`.
7. Android: repeat with a license tester, including an upgrade from Plus to Premium (replaces the subscription).
8. RevenueCat "Send test event" and a refund from the RevenueCat dashboard (`revoked`).

## Troubleshooting
| Symptom | Check |
|---|---|
| Paywall says "Purchases unavailable" | Expo Go or web; missing `EXPO_PUBLIC_REVENUECAT_*_KEY`; or the API has no webhook secret/secret key. |
| No prices / "Not available in your store" | Product ids in RevenueCat and the store don't match `subscription_plans`; products not approved/active; Paid Apps agreement. |
| Purchase stuck on "Confirming" | API can't reach RevenueCat (check logs for `subscription sync failed`), webhook URL or Authorization wrong, or user id mismatch. |
| Webhook 401 | Authorization value in RevenueCat must equal `REVENUECAT_WEBHOOK_AUTH` exactly. |
| Events stored as `ignored: no NutriQ user matches` | The app didn't log in to RevenueCat with the NutriQ user id before purchasing. |
| `failed` events | `SELECT event_type, attempts, error_message FROM subscription_webhook_events WHERE processing_status='failed'`. |

## Release checklist
- [ ] Store products, prices and the subscription group approved; trial offers set as intended.
- [ ] RevenueCat entitlements, offering and packages match the tables above.
- [ ] Production API has `REVENUECAT_SECRET_API_KEY`, `REVENUECAT_WEBHOOK_AUTH` (and optionally the signing secret) as secrets.
- [ ] RevenueCat webhook points at production and the test event returns 200.
- [ ] App build has both public SDK keys and the three legal URLs.
- [ ] Sandbox checklist above completed on both platforms.
- [ ] App Review notes explain where the paywall is (Profile → Subscription) and provide a demo account.
- [ ] Privacy labels / Data safety mention purchase history.
- [ ] Paywall disclosure, Terms, Privacy and Restore visible on the paywall (App Store guideline 3.1.2).
