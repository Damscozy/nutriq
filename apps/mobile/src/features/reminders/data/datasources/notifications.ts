/**
 * Local meal and hydration reminders (expo-notifications). Reminders are scheduled on the device from the
 * upcoming meals and the user's settings; the server stores only the settings. Voice read-out is opt-in and uses
 * the device's text-to-speech (expo-speech) while the app is open.
 */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import * as Speech from 'expo-speech';
import { Platform } from 'react-native';

import type { NotificationPermission, ReminderHandlers, ReminderNotifier } from '../../domain/repositories/ReminderRepository';
import { buildReminderSchedule, DEFAULT_REMINDER_SETTINGS, snoozeUntil, type PlannedReminder } from '../../domain/usecases/schedule';
import { remindersApi } from '@/services/api/endpoints';
import type { Meal, ReminderSettings } from '@/types/api';
import { deviceTimezone } from '@/utils/format';

const CHANNEL = 'reminders';
/** For messages from the dashboard. The server names it too (services/api/internal/notifications/push). */
const NEWS_CHANNEL = 'news';
const MEAL_CATEGORY = 'meal_reminder';
export const ACTION_DONE = 'mark_eaten';
export const ACTION_SNOOZE = 'snooze';

let configured = false;
let currentSettings: ReminderSettings | null = null;
let currentMeals: Meal[] | null = null;
let syncing: Promise<unknown> = Promise.resolve();
let asked = false;
let pushToken: string | null = null;

/** One-time setup: foreground presentation, the Android channel and the meal action buttons. */
export async function configureNotifications(): Promise<void> {
  if (configured || Platform.OS === 'web') return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Meal and water reminders',
      // eslint-disable-next-line import/namespace -- re-exported via `export *`, which the lint resolver misses
      importance: Notifications.AndroidImportance.HIGH,
    });
    await Notifications.setNotificationChannelAsync(NEWS_CHANNEL, {
      name: 'Messages from NutriQ',
      // eslint-disable-next-line import/namespace -- as above
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  await Notifications.setNotificationCategoryAsync(MEAL_CATEGORY, [
    { identifier: ACTION_DONE, buttonTitle: 'Mark eaten', options: { opensAppToForeground: true } },
    { identifier: ACTION_SNOOZE, buttonTitle: 'Snooze', options: { opensAppToForeground: false } },
  ]);
}

export async function notificationPermission(): Promise<NotificationPermission> {
  if (Platform.OS === 'web') return 'denied';
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const p = await Notifications.requestPermissionsAsync();
  if (p.granted) {
    void registerPushDevice().catch(() => undefined);
    await resyncReminders();
  }
  return p.granted;
}

/** Shows the system prompt if the user has never answered it, at most once per launch. */
export async function askForNotificationsOnce(): Promise<void> {
  if (asked || (await notificationPermission()) !== 'undetermined') return;
  asked = true;
  await requestNotificationPermission();
}

/** Android 12+ delivers reminders late unless the user allows exact alarms (off by default from Android 14). */
export async function exactAlarmsAllowed(): Promise<boolean> {
  return Platform.OS !== 'android' || (await Notifications.getExactAlarmPermissionsAsync()).granted;
}

export async function requestExactAlarms(): Promise<boolean> {
  const p = await Notifications.requestExactAlarmPermissionsAsync();
  if (p.granted) await resyncReminders();
  return p.granted;
}

function content(r: PlannedReminder): Notifications.NotificationContentInput {
  const meal = r.kind !== 'hydration';
  return {
    title: r.title,
    body: r.body,
    data: { kind: r.kind, meal_id: r.mealId ?? null },
    categoryIdentifier: meal ? MEAL_CATEGORY : undefined,
    sound: 'default',
  };
}

/**
 * Brings the scheduled reminders in line with the meals and settings. Returns how many were scheduled (0 without
 * permission). Syncs run one at a time, so an older one can never undo a newer one.
 */
export function syncReminders(meals: Meal[], settings: ReminderSettings): Promise<number> {
  currentSettings = settings;
  currentMeals = meals;
  const run = syncing.then(applySchedule);
  syncing = run.catch(() => undefined);
  return run;
}

/** Re-applies the last schedule: after a permission is granted, or when the app returns to the foreground. */
export async function resyncReminders(): Promise<void> {
  if (currentMeals && currentSettings) await syncReminders(currentMeals, currentSettings);
}

async function applySchedule(): Promise<number> {
  const meals = currentMeals;
  const settings = currentSettings;
  if (!meals || !settings || Platform.OS === 'web' || (await notificationPermission()) !== 'granted') return 0;
  const plan = buildReminderSchedule(meals, settings, new Date());
  const keep = new Set(plan.map((r) => r.id));
  // A snoozed reminder stays until its meal is eaten or skipped.
  for (const m of meals) if (m.status === 'planned') keep.add(`meal-${m.id}-snoozed`).add(`missed-${m.id}-snoozed`);
  for (const n of await Notifications.getAllScheduledNotificationsAsync()) {
    if (!keep.has(n.identifier)) await Notifications.cancelScheduledNotificationAsync(n.identifier);
  }
  // Scheduling an id again replaces it.
  for (const r of plan) {
    await Notifications.scheduleNotificationAsync({
      identifier: r.id,
      content: content(r),
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
    });
  }
  return plan.length;
}

/** Removes every scheduled reminder (sign-out, or the user turned reminders off). */
export async function clearReminders(): Promise<void> {
  currentSettings = null;
  currentMeals = null;
  if (Platform.OS === 'web') return;
  await syncing;
  await Notifications.cancelAllScheduledNotificationsAsync();
  await Notifications.dismissAllNotificationsAsync();
}

export function speak(text: string, voice: ReminderSettings['voice']): void {
  Speech.stop();
  Speech.speak(text, { language: voice.language, rate: voice.rate, pitch: voice.pitch });
}

/**
 * Listens for reminders arriving in the foreground (read aloud when voice is on) and for taps and action buttons.
 * Returns an unsubscribe function.
 */
export function startReminderListeners(handlers: ReminderHandlers): () => void {
  if (Platform.OS === 'web') return () => { };
  const received = Notifications.addNotificationReceivedListener((n) => {
    const s = currentSettings;
    if (!s?.voice.enabled) return;
    const { title, body, data } = n.request.content;
    if (data?.kind === 'message') return;
    speak([title, body].filter(Boolean).join('. '), s.voice);
  });
  const response = Notifications.addNotificationResponseReceivedListener((res) => {
    void handleResponse(handlers, res);
  });
  return () => {
    received.remove();
    response.remove();
  };
}

export async function handleResponse(handlers: ReminderHandlers, res: Notifications.NotificationResponse): Promise<void> {
  const req = res.notification.request;
  const data = req.content.data as { kind?: string; meal_id?: string | null; screen?: string };
  const mealId = data.meal_id ?? undefined;
  await Notifications.dismissNotificationAsync(req.identifier).catch(() => undefined);
  if (res.actionIdentifier === ACTION_SNOOZE) {
    const at = snoozeUntil(new Date(), currentSettings ?? DEFAULT_REMINDER_SETTINGS);
    await Notifications.scheduleNotificationAsync({
      identifier: `${req.identifier.replace(/-snoozed$/, '')}-snoozed`,
      content: { title: req.content.title, body: req.content.body, data: req.content.data, categoryIdentifier: MEAL_CATEGORY, sound: 'default' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
    return;
  }
  if (res.actionIdentifier === ACTION_DONE && mealId) {
    handlers.onEaten(mealId);
    return;
  }
  if (res.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) {
    if (mealId) handlers.onOpenMeal(mealId);
    else if (data.kind === 'message') handlers.onOpenMessage(data.screen ?? '');
    else if (data.kind === 'hydration') handlers.onOpenHome();
  }
}

/**
 * Registers this phone for messages from the dashboard. Android needs Firebase in the build (docs/messages.md), and both
 * need a real phone; otherwise it does nothing and local reminders still work.
 */
export async function registerPushDevice(): Promise<string | null> {
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  if (Platform.OS === 'web' || !Device.isDevice) return null;
  if ((await notificationPermission()) !== 'granted') return null;
  const token =
    Platform.OS === 'android'
      ? String((await Notifications.getDevicePushTokenAsync()).data)
      : projectId
        ? (await Notifications.getExpoPushTokenAsync({ projectId })).data
        : '';
  if (!token) return null;
  await remindersApi.registerDevice({ push_token: token, platform: Platform.OS === 'ios' ? 'ios' : 'android', timezone: deviceTimezone() });
  pushToken = token;
  return token;
}

/** Before sign-out, so that this phone gets nothing meant for the person who left. */
export async function unregisterPushDevice(): Promise<void> {
  if (!pushToken) return;
  const token = pushToken;
  pushToken = null;
  await remindersApi.unregisterDevice(token);
}

export const reminderNotifier: ReminderNotifier = {
  configure: configureNotifications,
  permission: notificationPermission,
  requestPermission: requestNotificationPermission,
  askOnce: askForNotificationsOnce,
  exactAlarmsAllowed,
  requestExactAlarms,
  sync: syncReminders,
  resync: resyncReminders,
  clear: clearReminders,
  listen: startReminderListeners,
  registerDevice: registerPushDevice,
  unregisterDevice: unregisterPushDevice,
  speak,
};
