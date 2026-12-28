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
- **Remote push** (Expo Push API, worker, which hands Android messages to Firebase) for messages an admin writes in the
  dashboard ([messages.md](../messages.md)). Planned: plan flagged for revalidation, weekly summary.

## Delivery on time
- The user picks how long before a meal they are reminded (`lead_minutes`: at mealtime, 5, 10, 15, 30, 45 or 60 minutes).
- Reminders are re-synced when notification permission is granted and whenever the app returns to the foreground. Syncs
  run one at a time, and a pending snooze is kept until its meal is eaten or skipped.
- Android 14+ denies exact alarms by default, which can make reminders late. The reminder settings show a card that opens
  the system setting. `USE_EXACT_ALARM` is not used, because Google Play limits it to alarm and calendar apps.
- Reminders cover a rolling 3 days, so they stop if the app is not opened for longer than that.

## Home screen widget
- "Next meal" (iOS small and medium, Android) shows calories left today and the next meal. It uses `expo-widgets`; the
  code is in `apps/mobile/src/features/widget`.
- The app works out every change for the next days in advance (`buildWidgetEntries`). iOS gets them as a timeline. Android
  has no timeline, so it redraws every 30 minutes (`plugins/withWidgetRefresh.js`) and picks the current entry.
- Sign-out empties the widget.
