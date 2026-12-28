import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';

import { useProfile } from '@/features/profile/presentation/queries';
import { queryKeys } from '@/services/query/client';
import type { FoodDetail } from '@/types/api';

import { foodUseCases } from '../di';
import type { FoodQuery } from '../domain/models/food';
import { catalogueRequest } from '../domain/usecases/foods';
import { catalogueAllergen } from '../domain/usecases/portion';

/**
 * Catalogue browsing and ranked search with infinite scroll. With a query of 2+ characters it uses /foods/search.
 * Items carry the user's eligibility and favourite flag (for_me).
 */
export function useFoodCatalogue(query: FoodQuery, options: { enabled?: boolean } = {}) {
  const request = catalogueRequest(query);
  return useInfiniteQuery({
    queryKey: queryKeys.foods({ ...request, mode: request.q ? 'search' : 'list' }),
    queryFn: ({ pageParam, signal }) => foodUseCases.browse(request, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    placeholderData: keepPreviousData,
    // Items carry the user's eligibility result, so they are refreshed often (and on any profile change).
    staleTime: 60_000,
    gcTime: 10 * 60_000, // each search is a list of its own, and nobody goes back to all of them
    enabled: options.enabled ?? true,
  });
}

export function useFoodCategories() {
  return useQuery({ queryKey: queryKeys.foodCategories, queryFn: ({ signal }) => foodUseCases.categories(signal), staleTime: 60 * 60_000 });
}

export function useRecentFoodSearches() {
  return useQuery({ queryKey: queryKeys.foodRecent, queryFn: ({ signal }) => foodUseCases.recentSearches(signal) });
}

export function useClearRecentFoodSearches() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => foodUseCases.clearRecentSearches(),
    onSuccess: () => qc.setQueryData(queryKeys.foodRecent, []),
  });
}

export function usePopularCatalogueFoods() {
  return useQuery({ queryKey: queryKeys.foodPopular, queryFn: ({ signal }) => foodUseCases.popular(signal), staleTime: 30 * 60_000 });
}

export function useFoodDetail(id: string) {
  return useQuery({ queryKey: queryKeys.food(id), queryFn: ({ signal }) => foodUseCases.detail(id, signal), enabled: !!id });
}

export function useFoodServings(id: string) {
  return useQuery({ queryKey: queryKeys.foodServings(id), queryFn: ({ signal }) => foodUseCases.servings(id, signal), enabled: !!id });
}

export function useFoodCategory(slug: string) {
  return useQuery({
    queryKey: queryKeys.foodCategory(slug),
    queryFn: ({ signal }) => foodUseCases.category(slug, signal),
    enabled: !!slug,
    staleTime: 60 * 60_000,
  });
}

/** The signed-in user's favourite foods (newest first), with infinite scroll. */
export function useFavouriteFoods(limit = 20) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.foodFavourites, limit],
    queryFn: ({ pageParam, signal }) => foodUseCases.favourites({ limit, cursor: pageParam }, signal),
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
    mutationFn: (next: boolean) => foodUseCases.setFavourite(foodId, next),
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
  return useQuery({ queryKey: queryKeys.foodRecentlyViewed, queryFn: () => foodUseCases.recentlyViewed(), staleTime: Infinity });
}

/** Remembers that the user opened a food (on this device only). */
export function useRecordFoodView(food: { id: string; name: string } | undefined) {
  const qc = useQueryClient();
  const id = food?.id;
  const name = food?.name;
  useEffect(() => {
    if (!id || !name) return;
    void foodUseCases.recordViewed({ id, name }).then((list) => qc.setQueryData(queryKeys.foodRecentlyViewed, list));
  }, [id, name, qc]);
}

/** Featured Nigerian dishes: real catalogue records, never a hard-coded list. */
export function useFeaturedNigerianFoods() {
  return useQuery({
    queryKey: queryKeys.foods({ featured: 'NG' }),
    queryFn: ({ signal }) => foodUseCases.featuredNigerian(signal),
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
