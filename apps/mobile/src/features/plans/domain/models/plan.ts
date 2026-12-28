import type { Macros, Meal, MealPlan, MealPlanSummary, MealSlot, PlanValidationIssue } from '@/types/api';

export const SLOT_LABELS: Record<MealSlot, string> = {
  breakfast: 'Breakfast',
  morning_snack: 'Morning snack',
  lunch: 'Lunch',
  afternoon_snack: 'Afternoon snack',
  dinner: 'Dinner',
  custom: 'Meal',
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

export const PLAN_STATUS_LABELS = {
  draft: 'Draft · needs your review',
  active: 'Active',
  archived: 'Archived',
  needs_revalidation: 'Needs revalidation',
} as const;

/** Plans waiting for the person: drafts to review, and plans a diet change put on hold. */
export const plansToReview = (plans: MealPlanSummary[]): MealPlanSummary[] => plans.filter((p) => p.status === 'draft' || p.status === 'needs_revalidation');

const PLAN_WINDOW_DAYS = 14;

/** Days for the week strip: two weeks from today, or the plan's last week once it is over. */
export function visibleDates(dates: string[], today: string): string[] {
  const ahead = dates.filter((d) => d >= today).slice(0, PLAN_WINDOW_DAYS);
  return ahead.length > 0 ? ahead : dates.slice(-7);
}

/** Past days on which every meal was eaten. */
export const finishedDates = (plan: MealPlan, today: string): string[] =>
  plan.days.filter((d) => d.date < today && d.meals.length > 0 && d.meals.every((m) => m.status === 'completed')).map((d) => d.date);
