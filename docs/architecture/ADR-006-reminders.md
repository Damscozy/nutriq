# ADR-006: Reminders & notifications

**Status:** Accepted

## Decision
- **Meal reminders are local notifications** (expo-notifications) computed on device from the active plan's meals
  (`GET /meals` for the next 7 days) and `ReminderSettings`. They do not depend on any AI request.
- A pure function `buildReminderSchedule(meals, settings, now, tz)` returns the desired set of notifications, each
  with a deterministic identifier (`meal:<mealId>:main`, `meal:<mealId>:missed`, `water:<date>:<HH:MM>`).
  The scheduler diffs desired vs. `getAllScheduledNotificationsAsync()` and only cancels/creates the difference,
  which prevents duplicates and makes rescheduling idempotent.
- Rescheduling triggers: app start/foreground, meals query changes, schedule edits, settings edits, timezone change
  (detected by comparing stored `Intl` timezone on foreground). Notifications use absolute date triggers computed in the
  device's current timezone, so DST shifts are handled when re-evaluated (iOS limit of 64 pending is respected by
  scheduling a rolling 3-day window, prioritised by time).
- Quiet hours suppress (not delay) hydration reminders; meal reminders inside quiet hours are kept silent (no sound).
- **Snooze** is a notification category action ("Snooze N min", "Mark eaten"); handled in the response listener.
  "Mark eaten" goes through the outbox.
- Missed-meal reminder fires `missed_meal_delay_minutes` after the meal time and is cancelled when the meal is completed/skipped.
- **Voice reminders** (opt-in): when a meal notification is received while the app is foregrounded, or the user taps it,
  `expo-speech` speaks the stored reminder text using the configured rate/pitch/language, skipping quiet hours.
  No AI call is needed. (Background speech is not reliably possible on iOS; documented limitation.)
- **Remote push** (Expo Push API, worker) only for server-side events: plan flagged for revalidation, weekly summary.
