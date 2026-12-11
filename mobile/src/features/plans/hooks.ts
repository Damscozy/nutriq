import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ApiError } from '@/services/api/errors';
import { dashboardApi, mealPlansApi, mealsApi, scheduleApi } from '@/services/api/endpoints';
import { patchMealEverywhere, queueMealAction, type MealAction } from '@/services/outbox/outbox';
import { queryKeys } from '@/services/query/client';
import type { GeneratePlanRequest, Meal, MealPlan, MealSlotConfig, PlanStatus } from '@/types/api';

export function useDashboard(date: string) {
  return useQuery({ queryKey: queryKeys.dashboard(date), queryFn: ({ signal }) => dashboardApi.get(date, { signal }) });
}

/** The active plan, or null when there is none (404 is an expected state, not an error). */
export function useActivePlan() {
  return useQuery({
    queryKey: queryKeys.activePlan,
    queryFn: async ({ signal }) => {
      try {
        return await mealPlansApi.active({ signal });
      } catch (e) {
        if (e instanceof ApiError && e.code === 'NOT_FOUND') return null;
        throw e;
      }
    },
  });
}

export function usePlans(status?: PlanStatus) {
  return useQuery({ queryKey: queryKeys.plans(status), queryFn: ({ signal }) => mealPlansApi.list(status, { signal }) });
}

export function usePlan(id: string) {
  return useQuery({ queryKey: queryKeys.plan(id), queryFn: ({ signal }) => mealPlansApi.get(id, { signal }), enabled: !!id });
}

export function useMeal(id: string) {
  return useQuery({ queryKey: queryKeys.meal(id), queryFn: ({ signal }) => mealsApi.get(id, { signal }), enabled: !!id });
}

export function useSubstitutes(mealId: string, itemId: string | null) {
  return useQuery({
    queryKey: queryKeys.substitutes(mealId, itemId ?? ''),
    queryFn: ({ signal }) => mealsApi.substitutes(mealId, itemId ?? '', 8, { signal }),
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
    mutationFn: (body: GeneratePlanRequest) => mealPlansApi.generate(body),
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
    mutationFn: ({ mealId, decision }: { mealId: string; decision: 'accept' | 'reject' }) => mealPlansApi.review(planId, mealId, decision),
    onSuccess: (meal) => qc.setQueryData<MealPlan>(queryKeys.plan(planId), (p) => replaceMealInPlan(p, meal)),
  });
}

export function useReplaceMeal(planId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ mealId, reason }: { mealId: string; reason?: string }) => mealPlansApi.replaceMeal(planId, mealId, { reason, use_ai: false }),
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
    mutationFn: () => mealPlansApi.validate(planId),
    onSuccess: (validation) => qc.setQueryData<MealPlan>(queryKeys.plan(planId), (p) => (p ? { ...p, validation } : p)),
  });
}

export function useActivatePlan(planId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => mealPlansApi.activate(planId),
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
    mutationFn: () => mealPlansApi.revalidate(planId),
    onSuccess: (plan) => {
      qc.setQueryData(queryKeys.plan(planId), plan);
      invalidatePlans(qc);
    },
  });
}

export function useDeletePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (planId: string) => mealPlansApi.remove(planId),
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
    mutationFn: ({ mealId, patch }: { mealId: string; patch: { scheduled_time?: string; is_favourite?: boolean } }) => mealsApi.patch(mealId, patch),
    onSuccess: (meal) => {
      patchMealEverywhere(qc, meal.id, () => meal);
      void qc.invalidateQueries({ queryKey: queryKeys.favourites });
    },
  });
}

export function useSubstitute(mealId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, foodId }: { itemId: string; foodId: string }) => mealsApi.substitute(mealId, itemId, foodId),
    onSuccess: (meal) => {
      patchMealEverywhere(qc, meal.id, () => meal);
      qc.setQueryData(queryKeys.meal(meal.id), meal);
      void qc.invalidateQueries({ queryKey: ['mealPlans', 'detail', meal.plan_id] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useSchedule() {
  return useQuery({ queryKey: queryKeys.schedule, queryFn: ({ signal }) => scheduleApi.get({ signal }) });
}

export function useUpdateSchedule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (slots: MealSlotConfig[]) => scheduleApi.put(slots),
    onSuccess: (res) => {
      qc.setQueryData(queryKeys.schedule, { slots: res.slots });
      void qc.invalidateQueries({ queryKey: queryKeys.profile });
      void qc.invalidateQueries({ queryKey: ['meals'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['mealPlans'] });
    },
  });
}
