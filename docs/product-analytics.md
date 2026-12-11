# Product analytics

Phase 11, slice 3. Backend: `services/api/internal/productanalytics` (migration 00008). App:
`apps/mobile/src/services/analytics`.

## Principles
- **Business analytics only.** Events describe app usage (screens, features, subscription steps), never health.
- **Pseudonymous.** Events are keyed by `analytics_subjects.subject_id`, not the user id. Reports return aggregates.
- **Closed catalogue.** Event names and property keys are allow-listed in code (`catalogue.go`, mirrored in
  `analytics.ts`). String values must be short identifiers (`^[A-Za-z0-9_.:-]{1,64}$`), so free text such as a search
  query, a food name or a note cannot be sent. No property carries weight, allergies, calories, amounts or food ids.
- **User control.** `PUT /analytics/consent { enabled: false }` stops collection and deletes the user's events.
  Deleting the account deletes the subject and every event (cascade).
- **Retention.** Raw events and daily rows older than `ANALYTICS_RETENTION_DAYS` (default 395) are purged daily by
  the worker job `purge_analytics`.

## Ingestion
`POST /api/v1/analytics/events`, 1–50 events, idempotent by client event id, rate-limited to 60 requests a minute per
user. The server adds the user's profile country and current subscription tier. Each accepted event also upserts
`analytics_daily_active(day, subject)`, the aggregation table behind DAU/WAU/MAU and retention.

The app batches events in memory (20 events or every 30 s, and when the app goes to the background), retries a failed
batch once, then drops it. Nothing is written to disk. Collection starts only after the server confirms the user has
not opted out, and stops on sign-out.

## Catalogue
Lifecycle: `app_opened`, `screen_viewed`, `signup_completed`, `onboarding_started`, `onboarding_step_completed`,
`onboarding_completed`. Usage: `meal_plan_generated`, `meal_logged`, `water_logged`, `food_searched`, `food_viewed`,
`assistant_message_sent`, `progress_viewed`, `notification_opened`, `region_changed`. Subscriptions (Phase 12):
`paywall_viewed` … `subscription_management_opened`.

Properties: `screen, source, trigger, method, period, category, country, plan_code, tier, billing_interval, platform,
error_code` (identifiers), `step` (0–50), `has_trial`, `has_results` (booleans).

Adding an event or property is a code change in both files and must pass a privacy review (docs/data-governance.md).

## Reports (role `admin` or `analyst`)
| Endpoint | What |
|---|---|
| `/admin/analytics/overview` | DAU series, WAU and MAU ending on `to`, active users in range, signups, paid starts and churn (from `subscription_history`), paid subscribers now, active users by country (groups under 5 shown as suppressed) |
| `/admin/analytics/events` | Events and unique users per event |
| `/admin/analytics/funnel?steps=a,b,c` | Ordered funnel; later steps must happen within `window_hours` of step 1 |
| `/admin/analytics/retention?weeks=8` | Weekly cohorts by first active week |
| `/admin/analytics/export.csv` | Daily aggregates only |

Grant the read-only role with `go run ./cmd/admin grant-role -email … -role analyst`.

## Not done yet
- Call sites: only the subscription events (Phase 12) and `app_opened` are emitted today. Screen and feature events
  are added as each screen is touched.
- An admin web dashboard (roadmap Phase 9) on top of these endpoints.
- Experiment exposures are tracked separately (docs/experimentation.md) and are not yet joined into funnels.
