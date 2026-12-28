import { foodsApi } from '@/services/api/endpoints';

import type { FoodRepository } from '../../domain/repositories/FoodRepository';

export const foodRepository: FoodRepository = {
  list: (query, signal) => foodsApi.list(query, { signal }),
  search: (query, signal) => foodsApi.search(query, { signal }),
  recentSearches: (signal) => foodsApi.recentSearches({ signal }),
  clearRecentSearches: () => foodsApi.clearRecentSearches(),
  popular: (signal) => foodsApi.popular({ signal }),
  categories: (signal) => foodsApi.categories({ signal }),
  category: (slug, signal) => foodsApi.category(slug, { signal }),
  detail: (id, signal) => foodsApi.get(id, { signal }),
  servings: (id, signal) => foodsApi.servings(id, { signal }),
  favourites: (page, signal) => foodsApi.favourites(page, { signal }),
  setFavourite: async (id, favourite) => {
    if (favourite) await foodsApi.addFavourite(id);
    else await foodsApi.removeFavourite(id);
  },
};
