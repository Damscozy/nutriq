import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/services/query/client';

import { consentUseCases } from '../di';

export function useAnalyticsConsent(enabled = true) {
  return useQuery({
    queryKey: queryKeys.analyticsConsent,
    queryFn: ({ signal }) => consentUseCases.get(signal),
    enabled,
    staleTime: 60 * 60_000,
  });
}

export function useSetAnalyticsConsent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => consentUseCases.set(enabled),
    onSuccess: (res) => qc.setQueryData(queryKeys.analyticsConsent, res),
  });
}
