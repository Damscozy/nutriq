import type { StickerName } from '@/components/ui/Sticker';
import type { FieldName } from '@/theme';
import type { Macros, Meal, MealPlan, MealSlot, PlanValidationIssue } from '@/types/api';

export const SLOT_LABELS: Record<MealSlot, string> = {
  breakfast: 'Breakfast',
  morning_snack: 'Morning snack',
  lunch: 'Lunch',
  afternoon_snack: 'Afternoon snack',
  dinner: 'Dinner',
  custom: 'Meal',
};

/** Each meal slot keeps one sticker and colour everywhere. */
export const SLOT_ART: Record<MealSlot, { sticker: StickerName; field: FieldName }> = {
  breakfast: { sticker: 'egg', field: 'sky' },
  morning_snack: { sticker: 'apple', field: 'leaf' },
  lunch: { sticker: 'rice', field: 'yolk' },
  afternoon_snack: { sticker: 'peanut', field: 'lilac' },
  dinner: { sticker: 'pot', field: 'peach' },
  custom: { sticker: 'plate', field: 'leaf' },
};

export function slotLabel(m: Pick<Meal, 'slot' | 'custom_label'>): string {
  return m.slot === 'custom' && m.custom_label ? m.custom_label : SLOT_LABELS[m.slot];
}

export interface Readiness {
  total: number;
  accepted: number;
  pending: number;
  rejected: number;
  errors: PlanValidationIssue[];
  warnings: PlanValidationIssue[];
  validated: boolean;
  ready: boolean;
}

/** What still blocks activation: every meal accepted and a validation with no errors. */
export function planReadiness(plan: MealPlan): Readiness {
  const meals = plan.days.flatMap((d) => d.meals);
  const accepted = meals.filter((m) => m.review_status === 'accepted').length;
  const rejected = meals.filter((m) => m.review_status === 'rejected').length;
  const issues = plan.validation?.issues ?? [];
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');
  const validated = plan.validation !== null;
  return {
    total: meals.length,
    accepted,
    pending: meals.length - accepted - rejected,
    rejected,
    errors,
    warnings,
    validated,
    ready: meals.length > 0 && accepted === meals.length && validated && errors.length === 0,
  };
}

/** Sum of the totals of completed meals (matches the server's definition of "consumed"). */
export function consumedFrom(meals: Meal[]): Macros {
  return meals
    .filter((m) => m.status === 'completed')
    .reduce<Macros>(
      (a, m) => ({
        calories: a.calories + m.totals.calories,
        protein_g: a.protein_g + m.totals.protein_g,
        carbs_g: a.carbs_g + m.totals.carbs_g,
        fat_g: a.fat_g + m.totals.fat_g,
      }),
      { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
    );
}

/** The next planned meal at or after `nowHHMM` (today), or the first planned meal for other dates. */
export function nextMeal(meals: Meal[], isToday: boolean, nowHHMM: string): Meal | null {
  return meals.find((m) => m.status === 'planned' && (!isToday || m.scheduled_time >= nowHHMM)) ?? null;
}

export function hhmm(d = new Date()): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Parses YYYY-MM-DD as a local calendar date. */
export function parseISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

export function addDaysISO(s: string, n: number): string {
  const d = parseISODate(s);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function shortDay(s: string): { weekday: string; day: string } {
  const d = parseISODate(s);
  return { weekday: d.toLocaleDateString(undefined, { weekday: 'short' }), day: String(d.getDate()) };
}

export function longDate(s: string): string {
  return parseISODate(s).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

/** Next Monday on or after the date (for "start next week"). */
export function nextMonday(fromISO: string): string {
  const d = parseISODate(fromISO);
  const delta = (8 - d.getDay()) % 7 || 7;
  return addDaysISO(fromISO, delta);
}

export const PLAN_STATUS_LABELS = {
  draft: 'Draft · needs your review',
  active: 'Active',
  archived: 'Archived',
  needs_revalidation: 'Needs revalidation',
} as const;
