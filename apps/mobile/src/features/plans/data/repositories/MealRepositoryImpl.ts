import { dashboardApi, mealsApi, scheduleApi } from '@/services/api/endpoints';

import type { MealRepository } from '../../domain/repositories/MealRepository';

export const mealRepository: MealRepository = {
  dashboard: (date, signal) => dashboardApi.get(date, { signal }),
  range: (from, to, signal) => mealsApi.range(from, to, { signal }),
  get: (id, signal) => mealsApi.get(id, { signal }),
  patch: (id, patch) => mealsApi.patch(id, patch),
  substitutes: (id, itemId, limit, signal) => mealsApi.substitutes(id, itemId, limit, { signal }),
  substitute: (id, itemId, foodId) => mealsApi.substitute(id, itemId, foodId),
  schedule: (signal) => scheduleApi.get({ signal }),
  saveSchedule: (slots) => scheduleApi.put(slots),
};
