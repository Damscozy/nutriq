import { ApiError } from '@/core/domain/errors';
import { mealPlansApi } from '@/services/api/endpoints';

import type { MealPlanRepository } from '../../domain/repositories/MealPlanRepository';

export const mealPlanRepository: MealPlanRepository = {
  list: (status, signal) => mealPlansApi.list(status, { signal }),
  async active(signal) {
    try {
      return await mealPlansApi.active({ signal });
    } catch (e) {
      // The server answers 404 when there is no active plan: an expected state, not an error.
      if (e instanceof ApiError && e.code === 'NOT_FOUND') return null;
      throw e;
    }
  },
  get: (id, signal) => mealPlansApi.get(id, { signal }),
  generate: (request) => mealPlansApi.generate(request),
  review: (planId, mealId, decision) => mealPlansApi.review(planId, mealId, decision),
  replaceMeal: (planId, mealId, options) => mealPlansApi.replaceMeal(planId, mealId, options),
  validate: (planId) => mealPlansApi.validate(planId),
  activate: (planId) => mealPlansApi.activate(planId),
  revalidate: (planId) => mealPlansApi.revalidate(planId),
  remove: (planId) => mealPlansApi.remove(planId),
};
