# ADR-008: Subscriptions through RevenueCat, with the backend as the authority

**Status:** Accepted (Phase 12). Builds the minimal subscription core; Phase 9 (admin, Paystack) extends it later.

## Context
NutriQ sells Plus and Premium as native in-app subscriptions. Apple and Google require their own billing for digital
subscriptions bought inside the app, so Paystack or Flutterwave cannot be used for these purchases. The app must
never unlock a feature because the device says a purchase succeeded, prices must come from the store, and the
provider should be swappable.

## Decision
- **RevenueCat** (`react-native-purchases`) wraps StoreKit and Google Play Billing on the device. The mobile code
  reaches it only through a `BillingProvider` interface (`features/subscriptions/domain/repositories/BillingProvider.ts`).
- The RevenueCat **App User ID is the NutriQ user id** (`Purchases.configure({ appUserID })` / `logIn` after sign-in,
  `logOut` on sign-out). The backend never accepts a user id or entitlement from the client.
- **The backend is the only authority** (`services/api/internal/subscriptions`). State changes only from:
  1. `POST /api/v1/webhooks/revenuecat`, authenticated by a shared Authorization value (constant-time compare)
     and/or an HMAC signature, stored once per event id (idempotent), then processed; and
  2. the RevenueCat REST API (`GET /v1/subscribers/{id}`, secret key, server-side only), used by
     `/subscriptions/sync`, `/subscriptions/restore` and webhook reconciliation.
- **Ordering:** with the REST key configured, every webhook triggers a full re-read of the customer, so out-of-order
  or duplicate deliveries converge on RevenueCat's current state. Without it, events are applied directly and any
  event older than `last_event_at` is ignored.
- **Failures:** a stored event that fails to process (for example RevenueCat unreachable) is acknowledged with 200,
  marked `failed`, and retried by the worker job `subscription_webhook_retry` (up to 10 attempts).
- **Access is computed at read time** from `expires_at` and the store grace period, so a missed EXPIRATION
  webhook can never keep paid access alive.
- **Catalogue in the database:** `subscription_tiers`, `subscription_entitlements`, `subscription_tier_entitlements`
  and `subscription_plans` (store product ids, never prices). AI features are hidden when no AI provider is configured,
  so the paywall never advertises something the server can't do.
- **Enforcement** happens in the API on each request (`subscriptions.Gate`): 403 `PREMIUM_REQUIRED`,
  429 `AI_LIMIT_REACHED`. Consumers depend on small interfaces to avoid import cycles.
- Money is stored as integer minor units with an ISO 4217 currency (`subscription_transactions`).
- Sandbox purchases are accepted by default (App Review and TestFlight use sandbox) and recorded as `environment=sandbox`.

## Consequences
- Purchases work only in development or store builds (not Expo Go, not web). The app says so instead of faking a store.
- Without `REVENUECAT_WEBHOOK_AUTH`/`_SIGNING_SECRET` and `REVENUECAT_SECRET_API_KEY` the server can't verify purchases,
  reports `billing.purchases_enabled=false`, and the app does not sell.
- Phase 9 can add Paystack for web/admin-granted plans by writing the same `subscriptions` row from a new provider.
