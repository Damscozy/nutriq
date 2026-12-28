import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { patchMealEverywhere, queueMealAction, type MealAction } from '@/services/outbox/outbox';
import { queryKeys } from '@/services/query/client';
import type { Meal, MealPlan, MealSlotConfig, PlanStatus } from '@/types/api';
import { addDaysISO } from '@/utils/dates';

import { planUseCases } from '../di';
import type { MealPatch } from '../domain/repositories/MealRepository';
import { UPCOMING_DAYS, type PlanRequest } from '../domain/usecases/plans';

export function useDashboard(date: string) {
  return useQuery({ queryKey: queryKeys.dashboard(date), queryFn: ({ signal }) => planUseCases.dashboard(date, signal) });
}

/** The active plan, or null when there is none (404 is an expected state, not an error). */
export function useActivePlan() {
  return useQuery({
    queryKey: queryKeys.activePlan,
    queryFn: ({ signal }) => planUseCases.active(signal),
  });
}

export function usePlans(status?: PlanStatus) {
  return useQuery({ queryKey: queryKeys.plans(status), queryFn: ({ signal }) => planUseCases.list(status, signal) });
}

export function usePlan(id: string) {
  return useQuery({ queryKey: queryKeys.plan(id), queryFn: ({ signal }) => planUseCases.get(id, signal), enabled: !!id });
}

export function useMeal(id: string) {
  return useQuery({ queryKey: queryKeys.meal(id), queryFn: ({ signal }) => planUseCases.meal(id, signal), enabled: !!id });
}

/** Upcoming meals used for reminders and the widget. */
export function useUpcomingMeals(from: string) {
  return useQuery({ queryKey: queryKeys.meals(from, addDaysISO(from, UPCOMING_DAYS)), queryFn: ({ signal }) => planUseCases.upcomingMeals(from, signal) });
}

export function useSubstitutes(mealId: string, itemId: string | null) {
  return useQuery({
    queryKey: queryKeys.substitutes(mealId, itemId ?? ''),
    queryFn: ({ signal }) => planUseCases.substitutes(mealId, itemId ?? '', signal),
    enabled: !!itemId,
    staleTime: 0,
  });
}

/** Refresh every plan- and meal-derived query after a plan changes state. */
function invalidatePlans(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: ['mealPlans'] });
  void qc.invalidateQueries({ queryKey: ['meals'] });
  void qc.invalidateQueries({ queryKey: ['dashboard'] });
}

export function useGeneratePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (request: PlanRequest) => planUseCases.generate(request),
    onSuccess: (plan) => {
      qc.setQueryData(queryKeys.plan(plan.id), plan);
      void qc.invalidateQueries({ queryKey: ['mealPlans', 'list'] });
    },
  });
}

function replaceMealInPlan(plan: MealPlan | undefined, meal: Meal): MealPlan | undefined {
  if (!plan) return plan;
  return {
    ...plan,
    days: plan.days.map((d) => ({ ...d, meals: d.meals.map((m) => (m.id === meal.id ? meal : m)) })),
  };
}

export function useReviewMeal(planId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ mealId, decision }: { mealId: string; decision: 'accept' | 'reject' }) => planUseCases.review(planId, mealId, decision),
    onSuccess: (meal) => qc.setQueryData<MealPlan>(queryKeys.plan(planId), (p) => replaceMealInPlan(p, meal)),
  });
}

export function useReplaceMeal(planId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ mealId, reason }: { mealId: string; reason?: string }) => planUseCases.replaceMeal(planId, mealId, reason),
    onSuccess: (meal) => {
      patchMealEverywhere(qc, meal.id, () => meal);
      // Totals and validation changed server-side.
      void qc.invalidateQueries({ queryKey: queryKeys.plan(planId) });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useValidatePlan(planId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => planUseCases.validate(planId),
    onSuccess: (validation) => qc.setQueryData<MealPlan>(queryKeys.plan(planId), (p) => (p ? { ...p, validation } : p)),
  });
}

export function useActivatePlan(planId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => planUseCases.activate(planId),
    onSuccess: (plan) => {
      qc.setQueryData(queryKeys.plan(planId), plan);
      qc.setQueryData(queryKeys.activePlan, plan);
      invalidatePlans(qc);
    },
    onError: () => void qc.invalidateQueries({ queryKey: queryKeys.plan(planId) }),
  });
}

export function useRevalidatePlan(planId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => planUseCases.revalidate(planId),
    onSuccess: (plan) => {
      qc.setQueryData(queryKeys.plan(planId), plan);
      invalidatePlans(qc);
    },
  });
}

export function useDeletePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (planId: string) => planUseCases.remove(planId),
    onSuccess: (_d, planId) => {
      qc.removeQueries({ queryKey: queryKeys.plan(planId) });
      void qc.invalidateQueries({ queryKey: ['mealPlans', 'list'] });
    },
  });
}

/** Complete/skip/reset through the offline outbox: instant locally, synced when online. */
export function useMealAction() {
  const qc = useQueryClient();
  return (mealId: string, action: MealAction) => queueMealAction(qc, mealId, action);
}

export function usePatchMeal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ mealId, patch }: { mealId: string; patch: MealPatch }) => planUseCases.patchMeal(mealId, patch),
    onSuccess: (meal) => {
      patchMealEverywhere(qc, meal.id, () => meal);
      void qc.invalidateQueries({ queryKey: queryKeys.favourites });
    },
  });
}

export function useSubstitute(mealId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, foodId }: { itemId: string; foodId: string }) => planUseCases.substitute(mealId, itemId, foodId),
    onSuccess: (meal) => {
      patchMealEverywhere(qc, meal.id, () => meal);
      qc.setQueryData(queryKeys.meal(meal.id), meal);
      void qc.invalidateQueries({ queryKey: ['mealPlans', 'detail', meal.plan_id] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useSchedule() {
  return useQuery({ queryKey: queryKeys.schedule, queryFn: ({ signal }) => planUseCases.schedule(signal) });
}

export function useUpdateSchedule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (slots: MealSlotConfig[]) => planUseCases.saveSchedule(slots),
    onSuccess: (res) => {
      qc.setQueryData(queryKeys.schedule, { slots: res.slots });
      void qc.invalidateQueries({ queryKey: queryKeys.profile });
      void qc.invalidateQueries({ queryKey: ['meals'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['mealPlans'] });
    },
  });
}
