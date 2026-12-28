import { router } from 'expo-router';
import { useMemo } from 'react';

import { useProfile } from '@/features/profile/presentation/queries';

import { recommendedCategories } from '../../domain/usecases/recommend';
import { openFood, openFoodSearch } from '../navigation';
import { useFavouriteFoods, useFeaturedNigerianFoods, useFoodCategories, usePopularCatalogueFoods, useRecentlyViewedFoods } from '../queries';

export function useFoodDiscoveryViewModel() {
  const categories = useFoodCategories();
  const featured = useFeaturedNigerianFoods();
  const popular = usePopularCatalogueFoods();
  const recent = useRecentlyViewedFoods();
  const favourites = useFavouriteFoods(5);
  const profile = useProfile();
  const topLevel = useMemo(() => (categories.data ?? []).filter((c) => c.parent === null && c.count > 0), [categories.data]);
  const recommended = useMemo(
    () => recommendedCategories(categories.data ?? [], profile.data?.food_categories ?? []),
    [categories.data, profile.data?.food_categories],
  );
  return {
    state: {
      favourites: favourites.data?.pages[0]?.items ?? [],
      recent: recent.data?.slice(0, 8) ?? [],
      popular: popular.data?.slice(0, 8) ?? [],
      recommended,
      featured: { items: featured.data?.items.slice(0, 6) ?? [], loading: featured.isPending, error: featured.isError ? featured.error : null },
      categories: { items: topLevel, loading: categories.isPending, error: categories.isError ? categories.error : null },
    },
    actions: {
      openFood,
      openCategory: (slug: string) => router.push({ pathname: '/foods/category/[slug]', params: { slug } }),
      openSearch: () => openFoodSearch(),
      openNigerian: () => openFoodSearch({ cuisine: 'Nigerian' }),
      openFavourites: () => router.push('/foods/favourites'),
      retryFeatured: () => void featured.refetch(),
      retryCategories: () => void categories.refetch(),
    },
  };
}
