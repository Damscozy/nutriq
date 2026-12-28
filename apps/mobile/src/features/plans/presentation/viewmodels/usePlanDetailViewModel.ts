import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';

import { confirm } from '@/components/ui/ConfirmSheet';
import { errorMessage } from '@/core/domain/errors';
import type { Meal } from '@/types/api';

import { planReadiness } from '../../domain/models/plan';
import { useActivatePlan, useDeletePlan, usePlan, useReplaceMeal, useRevalidatePlan, useReviewMeal, useValidatePlan } from '../queries';

export function usePlanDetailViewModel() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = usePlan(id);
  const validate = useValidatePlan(id);
  const activate = useActivatePlan(id);
  const revalidate = useRevalidatePlan(id);
  const remove = useDeletePlan();
  const [expanded, setExpanded] = useState<string | null>(null);
  const plan = query.data;
  const readiness = useMemo(() => plan && planReadiness(plan), [plan]);
  return {
    state: {
      plan,
      readiness,
      loading: query.isPending,
      error: query.error,
      isDraft: plan?.status === 'draft',
      /** Meals of a running plan can be swapped until they are eaten. */
      replaceable: plan?.status === 'needs_revalidation' || plan?.status === 'active',
      /** Meals the last check found a problem with. */
      flagged: new Set(readiness?.errors.map((i) => i.meal_id)),
      expanded,
      validating: validate.isPending,
      activating: activate.isPending,
      activateError: activate.error ? errorMessage(activate.error) : null,
      revalidating: revalidate.isPending,
      revalidateError: revalidate.error ? errorMessage(revalidate.error) : null,
      deleting: remove.isPending,
    },
    actions: {
      retry: () => void query.refetch(),
      toggle: (mealId: string) => setExpanded((e) => (e === mealId ? null : mealId)),
      openMeal: (mealId: string) => router.push(`/meal/${mealId}`),
      validate: () => validate.mutate(),
      activate: () => activate.mutate(undefined, { onSuccess: () => router.replace('/plan') }),
      revalidate: () => revalidate.mutate(),
      confirmDelete: () =>
        confirm({
          title: 'Delete this plan?',
          message: 'This cannot be undone.',
          action: 'Delete',
          danger: true,
          onConfirm: () => remove.mutate(id, { onSuccess: () => router.back() }),
        }),
    },
  };
}

/** Accept, reject or replace one meal of a plan. */
export function useMealReviewViewModel(planId: string, meal: Meal, replaceOnly: boolean) {
  const review = useReviewMeal(planId);
  const replace = useReplaceMeal(planId);
  const error = review.error ?? replace.error;
  return {
    state: {
      canAccept: !replaceOnly && meal.review_status !== 'accepted',
      canReject: !replaceOnly && meal.review_status !== 'rejected',
      busy: review.isPending || replace.isPending,
      replacing: replace.isPending,
      error: error ? errorMessage(error) : null,
    },
    actions: {
      accept: () => review.mutate({ mealId: meal.id, decision: 'accept' }),
      reject: () => review.mutate({ mealId: meal.id, decision: 'reject' }),
      replace: () => replace.mutate({ mealId: meal.id }),
    },
  };
}
