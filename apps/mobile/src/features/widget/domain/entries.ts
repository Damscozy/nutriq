/** What the home screen widget shows, worked out ahead of time so it stays right while the app is closed. */
import { consumedFrom, nextMeal, slotLabel } from '@/features/plans/domain/models/plan';
import { SLOT_ART } from '@/constants/slot-art';
import { addDaysISO } from '@/utils/dates';
import { localDateTime } from '@/features/reminders/domain/usecases/schedule';
import type { Season } from '@/features/seasons/domain/seasons';
import { readableOn } from '@/theme/tokens';
import type { Meal } from '@/types/api';
import { clock12, hhmm, todayISO } from '@/utils/format';

export type WidgetEntry = {
  /** Shown from this time (ms) until the next entry's. */
  at: number;
  calories: string;
  caloriesLabel: string;
  mealWhen: string;
  mealName: string;
  /** Which picture goes with the meal (see art.ts). */
  mealArt: string;
  /** Share of today's calories eaten, 0 to 1. Left out without a target: iOS cannot store null and the app would crash. */
  eaten?: number;
  /** Opened when the widget is tapped. */
  url: string;
};

/** Colours and mascot, the same for every entry. */
export type WidgetLook = { color: string; colorDark: string; ink: string; inkDark: string; rodo: string };

/** Home's yolk field and ink, light and dark. */
export const EVERYDAY_LOOK: WidgetLook = { color: '#FFC933', colorDark: '#663C0E', ink: '#2A1533', inkDark: '#F8F3FB', rodo: 'rodo' };

export function widgetLook(season: Season | null): WidgetLook {
  if (!season) return EVERYDAY_LOOK;
  const ink = readableOn(season.color);
  return { color: season.color, colorDark: season.color, ink, inkDark: ink, rodo: season.id };
}

/** Signed out, or nothing loaded yet. */
export const EMPTY_ENTRY: WidgetEntry = {
  at: 0,
  calories: 'NutriQ',
  caloriesLabel: 'Your day at a glance',
  mealWhen: 'Next meal',
  mealName: 'Open the app to see your meals',
  mealArt: 'plate',
  url: 'nutriq://',
};

function entryAt(meals: Meal[], target: number | null, t: Date): WidgetEntry {
  const today = todayISO(t);
  const todays = meals.filter((m) => m.date === today);
  const tomorrow = addDaysISO(today, 1);
  const later = nextMeal(todays, true, hhmm(t));
  const next = later ?? nextMeal(meals.filter((m) => m.date === tomorrow), false, '');
  const { calories: eaten } = consumedFrom(todays);
  const left = target === null ? null : Math.round(target - eaten);
  return {
    at: t.getTime(),
    ...(left === null
      ? { calories: EMPTY_ENTRY.calories, caloriesLabel: EMPTY_ENTRY.caloriesLabel }
      : // The same wording as Home, neutral around and above the target.
        Math.abs(left) < 50
        ? { calories: 'On target', caloriesLabel: 'Calories today' }
        : { calories: Math.abs(left).toLocaleString(), caloriesLabel: left > 0 ? 'Calories left' : 'Over your guide' }),
    mealWhen: next ? `${later ? '' : 'Tomorrow · '}${slotLabel(next)} · ${clock12(next.scheduled_time)}` : 'Next meal',
    mealName: next?.name ?? 'Nothing planned',
    mealArt: next ? SLOT_ART[next.slot].sticker : EMPTY_ENTRY.mealArt,
    ...(target ? { eaten: Math.min(1, eaten / target) } : {}),
    url: next ? `nutriq://meal/${next.id}` : 'nutriq://',
  };
}

/** One entry for now, one just after each coming meal time, and one at each midnight. */
export function buildWidgetEntries(meals: Meal[], target: number | null, now: Date): WidgetEntry[] {
  const sorted = [...meals].sort((a, b) => `${a.date}${a.scheduled_time}`.localeCompare(`${b.date}${b.scheduled_time}`));
  const times = new Set([now.getTime()]);
  for (const m of sorted) {
    times.add(localDateTime(m.date, '00:00').getTime());
    if (m.status === 'planned') times.add(localDateTime(m.date, m.scheduled_time).getTime() + 60_000);
  }
  return [...times]
    .filter((t) => t >= now.getTime())
    .sort((a, b) => a - b)
    .map((t) => entryAt(sorted, target, new Date(t)));
}
