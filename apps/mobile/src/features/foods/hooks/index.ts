import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { foodsApi, type FoodQuery } from '@/services/api/endpoints';
import { queryKeys } from '@/services/query/client';

/** Catalogue browsing and ranked search with infinite scroll. With a query of 2+ characters it uses /foods/search. */
export function useFoodCatalogue(query: FoodQuery) {
  const term = (query.q ?? '').trim();
  const searching = term.length >= 2;
  const q = { ...query, q: searching ? term : undefined, limit: 20 };
  return useInfiniteQuery({
    queryKey: queryKeys.foods({ ...q, mode: searching ? 'search' : 'list' }),
    queryFn: ({ pageParam, signal }) =>
      searching ? foodsApi.search({ ...q, q: term, cursor: pageParam }, { signal }) : foodsApi.list({ ...q, cursor: pageParam }, { signal }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  });
}

export function useFoodCategories() {
  return useQuery({ queryKey: queryKeys.foodCategories, queryFn: ({ signal }) => foodsApi.categories({ signal }), staleTime: 60 * 60_000 });
}

export function useRecentFoodSearches() {
  return useQuery({ queryKey: queryKeys.foodRecent, queryFn: ({ signal }) => foodsApi.recentSearches({ signal }) });
}

export function useClearRecentFoodSearches() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => foodsApi.clearRecentSearches(),
    onSuccess: () => qc.setQueryData(queryKeys.foodRecent, []),
  });
}

export function usePopularCatalogueFoods() {
  return useQuery({ queryKey: queryKeys.foodPopular, queryFn: ({ signal }) => foodsApi.popular({ signal }), staleTime: 30 * 60_000 });
}

export function useFoodDetail(id: string) {
  return useQuery({ queryKey: queryKeys.food(id), queryFn: ({ signal }) => foodsApi.get(id, { signal }), enabled: !!id });
}

export function useFoodServings(id: string) {
  return useQuery({ queryKey: queryKeys.foodServings(id), queryFn: ({ signal }) => foodsApi.servings(id, { signal }), enabled: !!id });
}
