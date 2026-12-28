import type { Meal, ReminderSettings } from '@/types/api';

import { buildReminderSchedule, DEFAULT_REMINDER_SETTINGS, inQuietHours, MAX_SCHEDULED, snoozeUntil } from '../domain/usecases/schedule';

function meal(over: Partial<Meal> = {}): Meal {
  return {
    id: 'm1', plan_id: 'p1', date: '2026-12-14', slot: 'lunch', custom_label: null, scheduled_time: '13:00', name: 'Jollof rice',
    description: '', image_url: null, instructions: [], prep_minutes: null, items: [],
    totals: { calories: 600, protein_g: 30, carbs_g: 80, fat_g: 15 }, estimated_cost: null, currency: 'NGN',
    status: 'planned', completed_at: null, review_status: 'accepted', recommendation_reason: null, is_favourite: false,
    updated_at: '2026-12-11T00:00:00Z', ...over,
  };
}

const settings = (over: Partial<ReminderSettings> = {}): ReminderSettings => ({ ...DEFAULT_REMINDER_SETTINGS, ...over });
const at = (h: number, m = 0, day = 14) => new Date(2026, 11, day, h, m);

describe('reminder schedule', () => {
  it('schedules a lead-time reminder and a missed-meal check for planned meals', () => {
    const r = buildReminderSchedule([meal()], settings(), at(9));
    expect(r.map((x) => [x.kind, x.at.getHours(), x.at.getMinutes()])).toEqual([
      ['meal', 12, 50],
      ['missed_meal', 14, 0],
    ]);
    expect(r[0]).toMatchObject({ id: 'meal-m1', mealId: 'm1', title: 'Lunch in 10 minutes' });
  });

  it('reminds at the chosen time before the meal', () => {
    const lunch = meal({ scheduled_time: '11:30' });
    const first = (lead: number) => buildReminderSchedule([lunch], settings({ lead_minutes: lead }), at(9))[0];
    expect(first(30)).toMatchObject({ at: at(11), title: 'Lunch in 30 minutes', body: 'Jollof rice at 11:30 AM.' });
    expect(first(60)).toMatchObject({ at: at(10, 30), title: 'Lunch in 1 hour' });
    expect(first(0)).toMatchObject({ at: at(11, 30), title: 'Time for lunch' });
  });

  it('skips completed meals, disabled slots, past times and quiet hours', () => {
    const meals = [
      meal({ id: 'done', status: 'completed' }),
      meal({ id: 'snack', slot: 'morning_snack', scheduled_time: '10:30' }),
      meal({ id: 'past', slot: 'breakfast', scheduled_time: '07:00' }),
      meal({ id: 'late', slot: 'dinner', scheduled_time: '22:30' }),
    ];
    const s = settings({ slot_enabled: { ...DEFAULT_REMINDER_SETTINGS.slot_enabled, morning_snack: false } });
    const r = buildReminderSchedule(meals, s, at(9));
    // breakfast missed-meal check (08:00) is in the past; dinner at 22:30 is inside quiet hours (and its check at 23:30).
    expect(r).toEqual([]);
  });

  it('respects the master switches', () => {
    const r = buildReminderSchedule([meal()], settings({ meal_reminders_enabled: false }), at(9));
    expect(r.map((x) => x.kind)).toEqual(['missed_meal']);
    expect(buildReminderSchedule([meal()], settings({ meal_reminders_enabled: false, missed_meal_enabled: false }), at(9))).toEqual([]);
  });

  it('spreads hydration nudges across the window and caps the total', () => {
    const s = settings({ hydration_reminders_enabled: true, hydration_interval_minutes: 120 });
    const today = buildReminderSchedule([], s, at(9), 0);
    expect(today.map((x) => x.at.getHours())).toEqual([10, 12, 14, 16, 18, 20]);
    const many = Array.from({ length: 40 }, (_, i) => meal({ id: `m${i}`, date: '2026-12-15', scheduled_time: `${String(8 + (i % 12)).padStart(2, '0')}:00` }));
    const capped = buildReminderSchedule(many, { ...s, hydration_interval_minutes: 30 }, at(9));
    expect(capped).toHaveLength(MAX_SCHEDULED);
    expect(capped.filter((x) => x.kind !== 'hydration')).toHaveLength(MAX_SCHEDULED);
  });

  it('handles quiet hours that wrap midnight', () => {
    const s = settings();
    expect(inQuietHours(at(23), s)).toBe(true);
    expect(inQuietHours(at(6, 0), s)).toBe(true);
    expect(inQuietHours(at(6, 30), s)).toBe(false);
    expect(inQuietHours(at(23), settings({ quiet_hours: { enabled: false, start: '22:00', end: '06:30' } }))).toBe(false);
  });

  it('snoozes past quiet hours', () => {
    const s = settings({ snooze_minutes: 15 });
    expect(snoozeUntil(at(12), s)).toEqual(at(12, 15));
    expect(snoozeUntil(at(21, 50), s)).toEqual(at(6, 30, 15));
    expect(snoozeUntil(at(1), s)).toEqual(at(6, 30));
  });
});
