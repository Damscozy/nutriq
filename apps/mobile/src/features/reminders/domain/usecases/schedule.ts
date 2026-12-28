/**
 * Builds the list of local notifications to schedule from upcoming meals and the user's reminder settings.
 * Pure (no Expo imports) so it can be unit tested. Times are interpreted in the device timezone, which the app
 * keeps in step with the profile timezone.
 */
import type { Meal, ReminderSettings } from '@/types/api';
import { slotLabel } from '@/features/plans/domain/models/plan';
import { clock12 } from '@/utils/format';

export type ReminderKind = 'meal' | 'missed_meal' | 'hydration';

export interface PlannedReminder {
  /** Stable id, so a re-sync produces the same identifiers. */
  id: string;
  kind: ReminderKind;
  at: Date;
  title: string;
  body: string;
  mealId?: string;
}

/** iOS keeps at most 64 pending local notifications per app; leave headroom for snoozes. */
export const MAX_SCHEDULED = 60;

function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.slice(0, 5).split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** True if the local time of `d` falls inside quiet hours (which may wrap past midnight). */
export function inQuietHours(d: Date, s: ReminderSettings): boolean {
  if (!s.quiet_hours.enabled) return false;
  const t = d.getHours() * 60 + d.getMinutes();
  const start = minutesOf(s.quiet_hours.start);
  const end = minutesOf(s.quiet_hours.end);
  if (start === end) return false;
  return start < end ? t >= start && t < end : t >= start || t < end;
}

/** Local Date for a YYYY-MM-DD date and HH:MM time. */
export function localDateTime(date: string, hhmm: string): Date {
  const [y, mo, d] = date.split('-').map(Number);
  const mins = minutesOf(hhmm);
  return new Date(y ?? 1970, (mo ?? 1) - 1, d ?? 1, Math.floor(mins / 60), mins % 60, 0, 0);
}

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function buildReminderSchedule(meals: Meal[], s: ReminderSettings, now: Date, horizonDays = 3): PlannedReminder[] {
  const out: PlannedReminder[] = [];
  // Through the end of the last day in range (local time).
  const horizon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + horizonDays + 1);
  const keep = (at: Date) => at > now && at < horizon && !inQuietHours(at, s);

  for (const m of meals) {
    if (m.status !== 'planned' || !s.slot_enabled[m.slot]) continue;
    const mealAt = localDateTime(m.date, m.scheduled_time);
    const label = slotLabel(m);
    if (s.meal_reminders_enabled) {
      const at = new Date(mealAt.getTime() - s.lead_minutes * 60_000);
      if (keep(at)) {
        out.push({
          id: `meal-${m.id}`,
          kind: 'meal',
          at,
          mealId: m.id,
          title: s.lead_minutes > 0 ? `${label} in ${s.lead_minutes === 60 ? '1 hour' : `${s.lead_minutes} minutes`}` : `Time for ${label.toLowerCase()}`,
          body: `${m.name} at ${clock12(m.scheduled_time)}.`,
        });
      }
    }
    if (s.missed_meal_enabled) {
      const at = new Date(mealAt.getTime() + s.missed_meal_delay_minutes * 60_000);
      if (keep(at)) {
        out.push({
          id: `missed-${m.id}`,
          kind: 'missed_meal',
          at,
          mealId: m.id,
          title: `Did you have your ${label.toLowerCase()}?`,
          body: `Mark ${m.name} as eaten or skipped to keep your progress accurate.`,
        });
      }
    }
  }

  if (s.hydration_reminders_enabled) {
    const start = minutesOf(s.hydration_window.start);
    const end = minutesOf(s.hydration_window.end);
    for (let day = 0; day <= horizonDays; day++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day);
      const date = isoDate(d);
      for (let t = start; t <= end; t += s.hydration_interval_minutes) {
        const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(t / 60), t % 60);
        if (keep(at)) {
          out.push({ id: `water-${date}-${t}`, kind: 'hydration', at, title: 'Time for some water', body: 'A glass of water keeps you on track for today.' });
        }
      }
    }
  }

  // Meal reminders matter most: when over the cap, drop hydration nudges first, then the latest reminders.
  out.sort((a, b) => a.at.getTime() - b.at.getTime());
  if (out.length <= MAX_SCHEDULED) return out;
  const meals_ = out.filter((r) => r.kind !== 'hydration');
  const water = out.filter((r) => r.kind === 'hydration');
  return [...meals_.slice(0, MAX_SCHEDULED), ...water.slice(0, Math.max(0, MAX_SCHEDULED - meals_.length))].sort(
    (a, b) => a.at.getTime() - b.at.getTime(),
  );
}

/** When a snoozed reminder should fire again: pushed past quiet hours if needed. */
export function snoozeUntil(now: Date, s: ReminderSettings): Date {
  let at = new Date(now.getTime() + s.snooze_minutes * 60_000);
  if (inQuietHours(at, s)) {
    const end = minutesOf(s.quiet_hours.end);
    const next = new Date(at.getFullYear(), at.getMonth(), at.getDate(), Math.floor(end / 60), end % 60);
    at = next > at ? next : new Date(next.getTime() + 24 * 60 * 60 * 1000);
  }
  return at;
}

/** Mirrors the server defaults (used before settings load and in tests). Voice is opt-in. */
export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  meal_reminders_enabled: true,
  slot_enabled: { breakfast: true, morning_snack: true, lunch: true, afternoon_snack: true, dinner: true, custom: true },
  lead_minutes: 10,
  missed_meal_enabled: true,
  missed_meal_delay_minutes: 60,
  snooze_minutes: 10,
  quiet_hours: { enabled: true, start: '22:00', end: '06:30' },
  hydration_reminders_enabled: false,
  hydration_interval_minutes: 120,
  hydration_window: { start: '08:00', end: '20:00' },
  voice: { enabled: false, rate: 1, pitch: 1, language: 'en-NG' },
  updated_at: '',
};
