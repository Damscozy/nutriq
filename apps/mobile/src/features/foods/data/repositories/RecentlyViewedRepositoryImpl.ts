import { readJSON, StorageKeys, writeJSON } from '@/services/storage/async';

import type { RecentlyViewedFood } from '../../domain/models/food';
import type { RecentlyViewedRepository } from '../../domain/repositories/FoodRepository';

/** Kept on this device only, and cleared on sign-out with the query cache. */
export const recentlyViewedRepository: RecentlyViewedRepository = {
  async read() {
    const list = await readJSON<RecentlyViewedFood[]>(StorageKeys.recentlyViewedFoods);
    return Array.isArray(list) ? list : [];
  },
  write: (list) => writeJSON(StorageKeys.recentlyViewedFoods, list),
};
