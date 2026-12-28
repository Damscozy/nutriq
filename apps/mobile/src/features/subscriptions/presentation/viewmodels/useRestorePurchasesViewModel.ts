import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Platform } from 'react-native';

import { track } from '@/services/analytics/analytics';
import { queryKeys } from '@/services/query/client';

import { subscriptionUseCases } from '../../di';
import { restoreErrorMessage } from '../../domain/usecases/paywall';
import { useSubscriptionStore } from '../state/subscriptionStore';

/** Restores through the store, then says what the server confirmed. */
export function useRestorePurchasesViewModel() {
  const qc = useQueryClient();
  const [restoring, setRestoring] = useState(false);
  const [result, setResult] = useState<{ message: string; failed: boolean } | null>(null);

  const restore = async () => {
    if (restoring) return;
    setRestoring(true);
    setResult(null);
    try {
      const status = await subscriptionUseCases.restore((s) => qc.setQueryData(queryKeys.subscriptionStatus, s));
      if (status.has_premium_access) {
        track('purchase_restored', { tier: status.tier, plan_code: status.plan_code ?? undefined, platform: Platform.OS });
        useSubscriptionStore.getState().clearPending();
      }
      void qc.invalidateQueries({ queryKey: ['subscriptions'] });
      const message = status.has_premium_access ? `Restored. You have NutriQ ${status.tier_name}.` : 'No active subscription was found for your store account.';
      setResult({ message, failed: false });
    } catch (e) {
      setResult({ message: restoreErrorMessage(e), failed: true });
    } finally {
      setRestoring(false);
    }
  };
  return { state: { restoring, result }, actions: { restore: () => void restore() } };
}
