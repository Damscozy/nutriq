import * as Notifications from 'expo-notifications';

import { DEFAULT_REMINDER_SETTINGS } from '../domain/usecases/schedule';
import type { Meal } from '@/types/api';

import { requestNotificationPermission, syncReminders } from '../data/datasources/notifications';

const mockScheduled = new Map<string, unknown>();
let mockGranted = true;
jest.mock('expo-router', () => ({ router: {} }));
jest.mock('expo-speech', () => ({}));
jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { DATE: 'date' },
  getPermissionsAsync: jest.fn(async () => ({ granted: mockGranted, canAskAgain: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: (mockGranted = true) })),
  getAllScheduledNotificationsAsync: jest.fn(async () => [...mockScheduled.keys()].map((identifier) => ({ identifier }))),
  cancelScheduledNotificationAsync: jest.fn(async (id: string) => void mockScheduled.delete(id)),
  scheduleNotificationAsync: jest.fn(async (r: { identifier: string }) => void mockScheduled.set(r.identifier, r)),
}));

const meal = (id: string, over: Partial<Meal> = {}) =>
  ({ id, date: '2026-12-14', slot: 'lunch', scheduled_time: '11:30', name: 'Jollof rice', status: 'planned', ...over }) as Meal;
const ids = () => [...mockScheduled.keys()].sort();

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 14, 9) });
  mockScheduled.clear();
  mockGranted = true;
});
afterEach(() => jest.useRealTimers());

describe('reminder sync', () => {
  it('drops outdated reminders but keeps a snooze until its meal is done', async () => {
    mockScheduled.set('meal-old', {});
    mockScheduled.set('meal-a-snoozed', {});
    await syncReminders([meal('a')], DEFAULT_REMINDER_SETTINGS);
    expect(ids()).toEqual(['meal-a', 'meal-a-snoozed', 'missed-a']);
    await syncReminders([meal('a', { status: 'completed' })], DEFAULT_REMINDER_SETTINGS);
    expect(ids()).toEqual([]);
  });

  it('ends on the latest meals when syncs overlap', async () => {
    await Promise.all([syncReminders([meal('a')], DEFAULT_REMINDER_SETTINGS), syncReminders([meal('b')], DEFAULT_REMINDER_SETTINGS)]);
    expect(ids()).toEqual(['meal-b', 'missed-b']);
  });

  it('schedules as soon as permission is granted', async () => {
    mockGranted = false;
    expect(await syncReminders([meal('a')], DEFAULT_REMINDER_SETTINGS)).toBe(0);
    await requestNotificationPermission();
    expect(ids()).toEqual(['meal-a', 'missed-a']);
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });
});
