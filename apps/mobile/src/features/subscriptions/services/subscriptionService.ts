import { subscriptionApi } from '@/services/api/endpoints';
import { isApiError } from '@/services/api/errors';
import type { SubscriptionStatus } from '@/types/api';

/**
 * Backend subscription calls. The backend is the only source of truth for access: nothing here, and nothing the
 * store SDK reports, unlocks a feature on its own.
 */
export const subscriptionService = {
  status: () => subscriptionApi.status(),
  offerings: () => subscriptionApi.offerings(),
  entitlements: () => subscriptionApi.entitlements(),
  history: (limit = 10) => subscriptionApi.history({ limit }),

  /**
   * Asks the server to re-read this user's state from RevenueCat. When the server has no RevenueCat secret key
   * (503 NOT_CONFIGURED) it falls back to the stored status, which webhooks keep current.
   */
  async refresh(kind: 'sync' | 'restore' = 'sync'): Promise<{ status: SubscriptionStatus; synced: boolean }> {
    try {
      const res = kind === 'restore' ? await subscriptionApi.restore() : await subscriptionApi.sync();
      return { status: res.status, synced: true };
    } catch (e) {
      if (isApiError(e) && e.code === 'NOT_CONFIGURED' && e.status === 503) {
        return { status: await subscriptionApi.status(), synced: false };
      }
      throw e;
    }
  },
};
