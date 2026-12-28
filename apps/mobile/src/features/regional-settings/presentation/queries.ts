import { useQuery } from '@tanstack/react-query';

import { queryKeys } from '@/services/query/client';

import { regionUseCases } from '../di';

/** Regions change rarely (admin only), so they stay fresh for an hour. */
export function useRegions() {
  return useQuery({ queryKey: queryKeys.regions, queryFn: ({ signal }) => regionUseCases.catalogue(signal), staleTime: 60 * 60_000 });
}
