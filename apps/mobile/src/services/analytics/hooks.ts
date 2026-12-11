import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { analyticsApi } from '@/services/api/endpoints';
import { queryKeys } from '@/services/query/client';

import { track } from './analytics';
import { startBackendAnalytics, stopBackendAnalytics } from './backendSink';

export function useAnalyticsConsent(enabled = true) {
  return useQuery({
    queryKey: queryKeys.analyticsConsent,
    queryFn: ({ signal }) => analyticsApi.consent({ signal }),
    enabled,
    staleTime: 60 * 60_000,
  });
}

export function useSetAnalyticsConsent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => analyticsApi.setConsent(enabled),
    onMutate: (enabled) => {
      // Stop immediately on opt-out, before the server answers.
      if (!enabled) stopBackendAnalytics();
    },
    onSuccess: (res) => qc.setQueryData(queryKeys.analyticsConsent, res),
  });
}

/**
 * Sends analytics only while signed in and only once the server confirms the user has not opted out.
 * Signing out or opting out stops collection and drops anything unsent.
 */
export function useAnalyticsSession(signedIn: boolean) {
  const consent = useAnalyticsConsent(signedIn);
  const on = signedIn && consent.data?.enabled === true;
  useEffect(() => {
    if (!on) {
      stopBackendAnalytics();
      return;
    }
    startBackendAnalytics();
    track('app_opened');
    return () => stopBackendAnalytics();
  }, [on]);
}
