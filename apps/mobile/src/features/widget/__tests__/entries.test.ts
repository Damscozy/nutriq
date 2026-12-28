import type { Meal } from '@/types/api';

import { SEASONS } from '@/features/seasons/domain/seasons';
import { buildWidgetEntries, EMPTY_ENTRY } from '../domain/usecases/entries';
import { EVERYDAY_LOOK, widgetLook } from '../presentation/look';

const meal = (id: string, date: string, time: string, over: Partial<Meal> = {}) =>
  ({ id, date, slot: 'lunch', custom_label: null, scheduled_time: time, name: `Meal ${id}`, status: 'planned', totals: { calories: 500, protein_g: 0, carbs_g: 0, fat_g: 0 }, ...over }) as Meal;
const at = (h: number, m = 0, day = 14) => new Date(2026, 11, day, h, m);

describe('widget entries', () => {
  const meals = [
    meal('next-day', '2026-12-15', '08:00', { slot: 'breakfast' }),
    meal('dinner', '2026-12-14', '19:00', { slot: 'dinner' }),
    meal('lunch', '2026-12-14', '11:30'),
    meal('eaten', '2026-12-14', '08:00', { status: 'completed' }),
  ];

  it('moves to the next meal as each one passes and starts afresh at midnight', () => {
    const e = buildWidgetEntries(meals, 2000, at(9));
    expect(e.map((x) => [new Date(x.at), x.mealWhen, x.calories])).toEqual([
      [at(9), 'Lunch · 11:30 AM', '1,500'],
      [at(11, 31), 'Dinner · 7:00 PM', '1,500'],
      [at(19, 1), 'Tomorrow · Breakfast · 8:00 AM', '1,500'],
      [at(0, 0, 15), 'Breakfast · 8:00 AM', '2,000'],
      [at(8, 1, 15), 'Next meal', '2,000'],
    ]);
    expect(e[0]).toMatchObject({ url: 'nutriq://meal/lunch', mealArt: 'rice', eaten: 0.25 });
    expect(e[4]).toMatchObject({ mealArt: 'plate', eaten: 0 });
  });

  it('stays neutral at and above the target, and without one', () => {
    const now = (target: number | null) => buildWidgetEntries(meals, target, at(9))[0];
    expect(now(520)).toMatchObject({ calories: 'On target' });
    expect(now(400)).toMatchObject({ calories: '100', caloriesLabel: 'Over your guide', eaten: 1 });
    expect(now(null)).toMatchObject({ calories: 'NutriQ', mealName: 'Meal lunch' });
    expect(buildWidgetEntries([], 2000, at(9))).toMatchObject([{ calories: '2,000', mealName: 'Nothing planned' }]);
  });

  it('never holds null or undefined, which iOS cannot store', () => {
    const values = [EMPTY_ENTRY, ...buildWidgetEntries(meals, null, at(9)), ...buildWidgetEntries([], 2000, at(9))].flatMap((e) => Object.values(e));
    expect(values.filter((v) => v === null || v === undefined)).toEqual([]);
  });

  it('dresses for the season, with text that reads on its colour', () => {
    expect(widgetLook(null)).toBe(EVERYDAY_LOOK);
    const look = (id: string) => widgetLook(SEASONS.find((s) => s.id === id)!);
    expect(look('christmas')).toMatchObject({ color: '#0B6B3A', ink: '#FFFFFF', rodo: 'christmas' });
    expect(look('easter')).toMatchObject({ ink: '#2A1533' });
  });
});
