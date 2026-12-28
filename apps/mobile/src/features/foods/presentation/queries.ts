import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';

import { useProfile } from '@/features/profile/presentation/queries';
import { foodsApi, type FoodQuery } from '@/services/api/endpoints';
import { queryKeys } from '@/services/query/client';
import type { FoodDetail } from '@/types/api';
import { catalogueAllergen } from '../domain/usecases/portion';
import { readRecentlyViewed, recordViewed } from '../data/datasources/recentlyViewed';

/**
 * Catalogue browsing and ranked search with infinite scroll. With a query of 2+ characters it uses /foods/search.
 * Items carry the user's eligibility and favourite flag (for_me).
 */
export function useFoodCatalogue(query: FoodQuery, options: { enabled?: boolean } = {}) {
  const term = (query.q ?? '').trim();
  const searching = term.length >= 2;
  const q = { ...query, q: searching ? term : undefined, limit: 20, for_me: true };
  return useInfiniteQuery({
    queryKey: queryKeys.foods({ ...q, mode: searching ? 'search' : 'list' }),
    queryFn: ({ pageParam, signal }) =>
      searching ? foodsApi.search({ ...q, q: term, cursor: pageParam }, { signal }) : foodsApi.list({ ...q, cursor: pageParam }, { signal }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    placeholderData: keepPreviousData,
    // Items carry the user's eligibility result, so they are refreshed often (and on any profile change).
    staleTime: 60_000,
    enabled: options.enabled ?? true,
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

export function useFoodCategory(slug: string) {
  return useQuery({
    queryKey: queryKeys.foodCategory(slug),
    queryFn: ({ signal }) => foodsApi.category(slug, { signal }),
    enabled: !!slug,
    staleTime: 60 * 60_000,
  });
}

/** The signed-in user's favourite foods (newest first), with infinite scroll. */
export function useFavouriteFoods(limit = 20) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.foodFavourites, limit],
    queryFn: ({ pageParam, signal }) => foodsApi.favourites({ limit, cursor: pageParam }, { signal }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
}

/**
 * Adds or removes a favourite. The detail screen updates at once; if the request fails the change is rolled back.
 * Lists are refetched afterwards because favourites change their order.
 */
export function useToggleFavourite(foodId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (next: boolean) => {
      if (next) await foodsApi.addFavourite(foodId);
      else await foodsApi.removeFavourite(foodId);
    },
    onMutate: async (next: boolean) => {
      await qc.cancelQueries({ queryKey: queryKeys.food(foodId) });
      const prev = qc.getQueryData<FoodDetail>(queryKeys.food(foodId));
      if (prev) qc.setQueryData<FoodDetail>(queryKeys.food(foodId), { ...prev, is_favourite: next });
      return { prev };
    },
    onError: (_e, _next, ctx) => {
      if (ctx?.prev) qc.setQueryData(queryKeys.food(foodId), ctx.prev);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.foodFavourites });
      void qc.invalidateQueries({ queryKey: ['foods'], predicate: (q) => q.queryKey[1] !== 'detail' && q.queryKey[1] !== 'servings' });
    },
  });
}

export function useRecentlyViewedFoods() {
  return useQuery({ queryKey: queryKeys.foodRecentlyViewed, queryFn: readRecentlyViewed, staleTime: Infinity });
}

/** Remembers that the user opened a food (on this device only). */
export function useRecordFoodView(food: { id: string; name: string } | undefined) {
  const qc = useQueryClient();
  const id = food?.id;
  const name = food?.name;
  useEffect(() => {
    if (!id || !name) return;
    void recordViewed({ id, name }).then((list) => qc.setQueryData(queryKeys.foodRecentlyViewed, list));
  }, [id, name, qc]);
}

/** Featured Nigerian dishes: real catalogue records, never a hard-coded list. */
export function useFeaturedNigerianFoods() {
  return useQuery({
    queryKey: queryKeys.foods({ featured: 'NG' }),
    queryFn: ({ signal }) => foodsApi.list({ cuisine: 'Nigerian', food_type: 'prepared_food', has_nutrition: true, limit: 10, for_me: true }, { signal }),
    staleTime: 30 * 60_000,
  });
}

/** Catalogue allergen codes from the user's profile allergies (custom allergies are matched by the backend). */
export function useMyCatalogueAllergens(): string[] {
  const profile = useProfile();
  return useMemo(
    () => (profile.data?.allergies ?? []).filter((a) => a.allergen !== 'custom').map((a) => catalogueAllergen(a.allergen)),
    [profile.data?.allergies],
  );
}
