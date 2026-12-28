import { useState } from 'react';

/** The spinner shows only for a pull. Shown for refetches in the background too, it would push the page down each time. */
export function usePullToRefresh(refetch: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  const refresh = () => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  };
  return { refreshing, refresh };
}
