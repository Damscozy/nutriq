import { useAnalyticsConsent, useSetAnalyticsConsent } from '@/features/analytics/presentation/queries';

/** Turning usage data off also deletes the usage events already collected. */
export function useAnalyticsRowViewModel() {
  const consent = useAnalyticsConsent();
  const set = useSetAnalyticsConsent();
  return {
    state: { enabled: set.isPending ? set.variables : (consent.data?.enabled ?? true), disabled: consent.isPending || set.isPending },
    actions: { setEnabled: (v: boolean) => set.mutate(v) },
  };
}
