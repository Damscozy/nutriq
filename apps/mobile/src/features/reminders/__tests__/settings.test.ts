import type { Meal } from '@/types/api';

import { DEFAULT_REMINDER_SETTINGS as base } from '../domain/usecases/schedule';
import { leadExample, reminderTimesValid } from '../domain/usecases/settings';

it('needs water reminders to start before they end, but lets quiet hours pass midnight', () => {
  expect(reminderTimesValid({ ...base, quiet_hours: { enabled: true, start: '22:00', end: '06:00' } })).toBe(true);
  expect(reminderTimesValid({ ...base, hydration_window: { start: '20:00', end: '08:00' } })).toBe(false);
  expect(reminderTimesValid({ ...base, hydration_window: { start: '8am', end: '20:00' } })).toBe(false);
});

it('says when the reminder for the next meal will come', () => {
  const meal = { date: '2026-12-14', slot: 'lunch', scheduled_time: '11:30', status: 'planned' } as Meal;
  const s = { ...base, lead_minutes: 30 };
  expect(leadExample([meal], s, new Date(2026, 11, 14, 9))).toContain('remind you at 11:00 AM');
  expect(leadExample([meal], s, new Date(2026, 11, 14, 11, 10))).toContain('too soon');
  expect(leadExample([meal], s, new Date(2026, 11, 14, 12))).toBeNull();
});
