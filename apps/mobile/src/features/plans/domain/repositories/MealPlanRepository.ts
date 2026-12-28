import type { GeneratePlanRequest, Meal, MealPlan, MealPlanSummary, PlanStatus, PlanValidation } from '@/types/api';

export interface MealPlanRepository {
  list(status?: PlanStatus, signal?: AbortSignal): Promise<MealPlanSummary[]>;
  /** The active plan, or null when there is none. */
  active(signal?: AbortSignal): Promise<MealPlan | null>;
  get(id: string, signal?: AbortSignal): Promise<MealPlan>;
  generate(request: GeneratePlanRequest): Promise<MealPlan>;
  review(planId: string, mealId: string, decision: 'accept' | 'reject'): Promise<Meal>;
  replaceMeal(planId: string, mealId: string, options: { reason?: string; use_ai: boolean }): Promise<Meal>;
  validate(planId: string): Promise<PlanValidation>;
  activate(planId: string): Promise<MealPlan>;
  revalidate(planId: string): Promise<MealPlan>;
  remove(planId: string): Promise<void>;
}
