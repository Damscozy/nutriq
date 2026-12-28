import { slotLabel } from '@/features/plans/domain/models/plan';
import type { Meal, ReminderSettings } from '@/types/api';
import { clock12, hhmm } from '@/utils/format';

import { localDateTime } from './schedule';

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Every time is readable, and water reminders start before they end. Quiet hours may run past midnight. */
export function reminderTimesValid(s: ReminderSettings): boolean {
  const { start, end } = s.hydration_window;
  return [s.quiet_hours.start, s.quiet_hours.end, start, end].every((t) => CLOCK.test(t)) && start < end;
}

/** "Your next meal is Lunch at 11:30 AM, so we'll remind you at 11:00 AM." */
export function leadExample(meals: Meal[], s: ReminderSettings, now = new Date()): string | null {
  const next = meals.find((m) => m.status === 'planned' && s.slot_enabled[m.slot] && localDateTime(m.date, m.scheduled_time) > now);
  if (!next) return null;
  const at = new Date(localDateTime(next.date, next.scheduled_time).getTime() - s.lead_minutes * 60_000);
  const meal = `Your next meal is ${slotLabel(next)} at ${clock12(next.scheduled_time)}`;
  return at > now ? `${meal}, so we’ll remind you at ${clock12(hhmm(at))}.` : `${meal}, which is too soon for this reminder.`;
}
