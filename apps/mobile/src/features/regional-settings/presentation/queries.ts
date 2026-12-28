import { useQuery } from '@tanstack/react-query';

import { regionsApi } from '@/services/api/endpoints';
import { queryKeys } from '@/services/query/client';

/** Regions change rarely (admin only), so they stay fresh for an hour. */
export function useRegions() {
  return useQuery({ queryKey: queryKeys.regions, queryFn: ({ signal }) => regionsApi.list({ signal }), staleTime: 60 * 60_000 });
}
