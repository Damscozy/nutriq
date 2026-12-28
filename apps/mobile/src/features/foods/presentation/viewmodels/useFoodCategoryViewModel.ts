import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { openFood } from '../navigation';
import { useFoodCatalogue, useFoodCategory } from '../queries';
import { useFoodFilters } from './useFoodFilters';
import { usePagedFoods } from './usePagedFoods';

export function useFoodCategoryViewModel() {
  const { slug = '' } = useLocalSearchParams<{ slug: string }>();
  const category = useFoodCategory(slug);
  const [sub, setSub] = useState<string | undefined>();
  const filters = useFoodFilters();
  const paged = usePagedFoods(useFoodCatalogue({ category: sub ?? slug, ...filters.query }, { enabled: !!slug }));
  const c = category.data;
  return {
    state: {
      foods: { ...paged, loading: paged.loading || category.isPending },
      filters,
      name: c?.name ?? 'Category',
      path: c && c.path.length > 1 ? c.path.map((p) => p.name).join(' › ') : null,
      description: c?.description,
      count: c?.count,
      subcategories: c?.subcategories.filter((s) => s.count > 0) ?? [],
      hasSubcategories: !!c && c.subcategories.length > 0,
      selected: sub,
      error: category.isError ? category.error : null,
    },
    actions: {
      openFood,
      retry: () => void category.refetch(),
      showAll: () => setSub(undefined),
      toggleSubcategory: (s: string) => setSub(sub === s ? undefined : s),
    },
  };
}
