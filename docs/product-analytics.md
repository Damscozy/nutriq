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
Lifecycle: `app_opened`, `app_left`, `screen_viewed`, `signup_completed`, `onboarding_started`, `onboarding_step_completed`,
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
| `/admin/analytics/screens` | Screens open now, people, views and exits per screen, and how far new accounts and onboarding get |
| `/admin/analytics/retention?weeks=8` | Weekly cohorts by first active week |
| `/admin/analytics/export.csv` | Daily aggregates only |

Grant the read-only role with `go run ./cmd/admin grant-role -email … -role analyst`.

## Screens
`apps/mobile/src/services/analytics/screens.ts` sends `screen_viewed` each time a screen opens, named by its route and
never by what it shows: every food is `foods.id`. Onboarding adds its `step`. `app_left` is sent when the app goes to the
background, and the open screen is sent again when the person comes back. Screens before sign-in are not recorded, because
nobody there has been able to choose yet; the accounts themselves show how many people stop before confirming their email.

In the report a visit ends when nothing is opened for 30 minutes, and its last screen is where the person left. "Now" is
each person's latest screen if it arrived in the last 10 minutes and no `app_left` followed. A new screen needs a name in
`apps/admin/src/screens.ts`.

Privacy review, 2026-12-28: the Privacy Policy already says that we record which screens are used, under a random ID, and
the existing switch in Profile turns it off and deletes it. No change to the policy was needed.

## Not done yet
- Call sites: feature events such as `meal_logged` are not emitted yet.
- Experiment exposures are tracked separately (docs/experimentation.md) and are not yet joined into funnels.
