import Constants from 'expo-constants';

import { useAnalyticsConsent, useSetAnalyticsConsent } from '@/services/analytics/hooks';
import { useAppUpdate } from '@/services/updates/ota';

export function useUpdateRowViewModel() {
  const { ready, busy, message, updatedAt, check, restart } = useAppUpdate();
  const updated = updatedAt ? `, updated ${updatedAt.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : '';
  return {
    state: {
      subtitle: message ?? `Version ${Constants.expoConfig?.version ?? ''}${updated}`,
      action: ready ? 'Restart' : busy ? 'Checking…' : 'Check',
      busy,
    },
    actions: { press: () => void (ready ? restart() : check()) },
  };
}

/** Turning usage data off also deletes the usage events already collected. */
export function useAnalyticsRowViewModel() {
  const consent = useAnalyticsConsent();
  const set = useSetAnalyticsConsent();
  return {
    state: { enabled: set.isPending ? set.variables : (consent.data?.enabled ?? true), disabled: consent.isPending || set.isPending },
    actions: { setEnabled: (v: boolean) => set.mutate(v) },
  };
}
