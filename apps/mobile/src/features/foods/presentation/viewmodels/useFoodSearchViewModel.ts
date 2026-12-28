import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { MIN_SEARCH_LENGTH } from '../../domain/usecases/foods';
import { openFood } from '../navigation';
import { useClearRecentFoodSearches, useFoodCatalogue, useRecentFoodSearches } from '../queries';
import { useFoodFilters } from './useFoodFilters';
import { usePagedFoods } from './usePagedFoods';

export function useFoodSearchViewModel() {
  const params = useLocalSearchParams<{ q?: string; cuisine?: string; category?: string }>();
  const [query, setQuery] = useState(params.q ?? '');
  const filters = useFoodFilters();
  const term = query.trim();
  const searching = term.length >= MIN_SEARCH_LENGTH;
  const narrowed = filters.count > 0 || !!params.cuisine || !!params.category;
  const foods = usePagedFoods(
    useFoodCatalogue({ q: term, cuisine: params.cuisine, category: params.category, ...filters.query }, { enabled: searching || narrowed }),
  );
  const recent = useRecentFoodSearches();
  const clearRecent = useClearRecentFoodSearches();

  let emptyMessage = 'No foods match these filters.';
  if (filters.hidingAllergens)
    emptyMessage = `${searching ? `Nothing matches “${term}”` : 'Nothing matches'} once foods with your allergens are hidden. You can show them from Filters and sorting.`;
  else if (searching) emptyMessage = `Nothing matches “${term}”. Try another spelling or fewer filters.`;

  return {
    state: {
      query,
      autoFocus: !params.q && !params.cuisine && !params.category,
      cuisine: params.cuisine,
      foods,
      filters,
      /** Nothing to look up yet, so past searches and ideas are shown instead of results. */
      suggesting: !searching && !narrowed,
      recentSearches: recent.data?.map((r) => r.query) ?? [],
      clearingRecent: clearRecent.isPending,
      resultsFor: searching ? ` for “${term}”` : '',
      emptyMessage,
    },
    actions: {
      search: setQuery,
      openFood,
      clearRecent: () => clearRecent.mutate(),
      clearCuisine: () => router.setParams({ cuisine: undefined }),
    },
  };
}
