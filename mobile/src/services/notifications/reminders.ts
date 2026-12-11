/**
 * Local meal and hydration reminders (expo-notifications). Reminders are scheduled on the device from the
 * upcoming meals and the user's settings; the server stores only the settings. Voice read-out is opt-in and uses
 * the device's text-to-speech (expo-speech) while the app is open.
 */
import type { QueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import * as Speech from 'expo-speech';
import { Platform } from 'react-native';

import { buildReminderSchedule, DEFAULT_REMINDER_SETTINGS, snoozeUntil, type PlannedReminder } from '@/features/reminders/schedule';
import { remindersApi } from '@/services/api/endpoints';
import { queueMealAction } from '@/services/outbox/outbox';
import type { Meal, ReminderSettings } from '@/types/api';
import { deviceTimezone } from '@/utils/format';

const CHANNEL = 'reminders';
const MEAL_CATEGORY = 'meal_reminder';
export const ACTION_DONE = 'mark_eaten';
export const ACTION_SNOOZE = 'snooze';

let configured = false;
let currentSettings: ReminderSettings | null = null;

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
  }
  await Notifications.setNotificationCategoryAsync(MEAL_CATEGORY, [
    { identifier: ACTION_DONE, buttonTitle: 'Mark eaten', options: { opensAppToForeground: true } },
    { identifier: ACTION_SNOOZE, buttonTitle: 'Snooze', options: { opensAppToForeground: false } },
  ]);
}

export async function notificationPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  if (Platform.OS === 'web') return 'denied';
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const p = await Notifications.requestPermissionsAsync();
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
 * Replaces every scheduled reminder with a fresh schedule. Returns how many were scheduled (0 without permission).
 */
export async function syncReminders(meals: Meal[], settings: ReminderSettings, now = new Date()): Promise<number> {
  currentSettings = settings;
  if (Platform.OS === 'web' || (await notificationPermission()) !== 'granted') return 0;
  const plan = buildReminderSchedule(meals, settings, now);
  await Notifications.cancelAllScheduledNotificationsAsync();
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
  if (Platform.OS === 'web') return;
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
export function startReminderListeners(qc: QueryClient): () => void {
  if (Platform.OS === 'web') return () => {};
  const received = Notifications.addNotificationReceivedListener((n) => {
    const s = currentSettings;
    if (!s?.voice.enabled) return;
    const { title, body } = n.request.content;
    speak([title, body].filter(Boolean).join('. '), s.voice);
  });
  const response = Notifications.addNotificationResponseReceivedListener((res) => {
    void handleResponse(qc, res);
  });
  return () => {
    received.remove();
    response.remove();
  };
}

export async function handleResponse(qc: QueryClient, res: Notifications.NotificationResponse): Promise<void> {
  const req = res.notification.request;
  const data = req.content.data as { kind?: string; meal_id?: string | null };
  const mealId = data.meal_id ?? undefined;
  await Notifications.dismissNotificationAsync(req.identifier).catch(() => undefined);
  if (res.actionIdentifier === ACTION_SNOOZE) {
    const at = snoozeUntil(new Date(), currentSettings ?? DEFAULT_REMINDER_SETTINGS);
    await Notifications.scheduleNotificationAsync({
      identifier: `${req.identifier}-snoozed`,
      content: { title: req.content.title, body: req.content.body, data: req.content.data, categoryIdentifier: MEAL_CATEGORY, sound: 'default' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
    return;
  }
  if (res.actionIdentifier === ACTION_DONE && mealId) {
    queueMealAction(qc, mealId, 'complete');
    return;
  }
  if (res.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) {
    if (mealId) router.push({ pathname: '/meal/[id]', params: { id: mealId } });
    else if (data.kind === 'hydration') router.navigate('/');
  }
}

/**
 * Registers this device for server-side pushes (plan flagged for review, AI plan ready). Needs an EAS project id
 * (`EAS_PROJECT_ID`) and a physical device; otherwise it does nothing and local reminders still work.
 */
export async function registerPushDevice(): Promise<string | null> {
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  if (Platform.OS === 'web' || !Device.isDevice || !projectId) return null;
  if ((await notificationPermission()) !== 'granted') return null;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  await remindersApi.registerDevice({ push_token: token, platform: Platform.OS === 'ios' ? 'ios' : 'android', timezone: deviceTimezone() });
  return token;
}
