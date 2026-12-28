import { useMemo } from 'react';

import type { Food } from '@/types/api';

interface PagedQuery {
  data: { pages: { items: Food[]; total?: number }[] } | undefined;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
  refetch: () => unknown;
}

export interface PagedFoods {
  items: Food[];
  total: number | undefined;
  loading: boolean;
  loadingMore: boolean;
  /** Set only when there is nothing to show instead. */
  error: unknown;
  loadMore: () => void;
  retry: () => void;
}

/** Flattens an infinite query into what `FoodList` shows. */
export function usePagedFoods(query: PagedQuery): PagedFoods {
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  return {
    items,
    total: query.isPending ? undefined : query.data?.pages[0]?.total,
    loading: query.isPending,
    loadingMore: query.isFetchingNextPage,
    error: query.isError && items.length === 0 ? query.error : null,
    loadMore: () => {
      if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
    },
    retry: () => void query.refetch(),
  };
}
