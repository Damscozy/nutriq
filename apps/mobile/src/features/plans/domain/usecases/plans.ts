import type { GeneratePlanRequest, MealSlotConfig, PlanStatus } from '@/types/api';
import { addDaysISO } from '@/utils/dates';

import type { MealPlanRepository } from '../repositories/MealPlanRepository';
import type { MealPatch, MealRepository } from '../repositories/MealRepository';

/** Reminders and the home widget look at today and the next two days. */
export const UPCOMING_DAYS = 2;
const SUBSTITUTE_CHOICES = 8;

/** What the person asked for on the "New meal plan" screen. */
export interface PlanRequest {
  period: GeneratePlanRequest['period'];
  startDate: string;
  notes: string;
  useAI: boolean;
}

export function createPlanUseCases(plans: MealPlanRepository, meals: MealRepository) {
  return {
    list: (status?: PlanStatus, signal?: AbortSignal) => plans.list(status, signal),
    active: (signal?: AbortSignal) => plans.active(signal),
    get: (id: string, signal?: AbortSignal) => plans.get(id, signal),
    /** Asked for only after the person agreed that a plan is general guidance, so it is always confirmed. */
    generate: ({ period, startDate, notes, useAI }: PlanRequest) =>
      plans.generate({ period, start_date: startDate, notes: notes.trim() || undefined, use_ai: useAI, confirmed: true }),
    review: (planId: string, mealId: string, decision: 'accept' | 'reject') => plans.review(planId, mealId, decision),
    /** Single meals are always swapped by the rule-based planner. */
    replaceMeal: (planId: string, mealId: string, reason?: string) => plans.replaceMeal(planId, mealId, { reason, use_ai: false }),
    validate: (planId: string) => plans.validate(planId),
    activate: (planId: string) => plans.activate(planId),
    revalidate: (planId: string) => plans.revalidate(planId),
    remove: (planId: string) => plans.remove(planId),

    dashboard: (date: string, signal?: AbortSignal) => meals.dashboard(date, signal),
    upcomingMeals: (from: string, signal?: AbortSignal) => meals.range(from, addDaysISO(from, UPCOMING_DAYS), signal),
    meal: (id: string, signal?: AbortSignal) => meals.get(id, signal),
    patchMeal: (id: string, patch: MealPatch) => meals.patch(id, patch),
    substitutes: (mealId: string, itemId: string, signal?: AbortSignal) => meals.substitutes(mealId, itemId, SUBSTITUTE_CHOICES, signal),
    substitute: (mealId: string, itemId: string, foodId: string) => meals.substitute(mealId, itemId, foodId),
    schedule: (signal?: AbortSignal) => meals.schedule(signal),
    saveSchedule: (slots: MealSlotConfig[]) => meals.saveSchedule(slots),
  };
}
