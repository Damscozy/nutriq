import { isApiError } from '@/core/domain/errors';
import { subscriptionApi } from '@/services/api/endpoints';

import type { SubscriptionRepository } from '../../domain/repositories/SubscriptionRepository';

export const subscriptionRepository: SubscriptionRepository = {
  status: () => subscriptionApi.status(),
  offerings: () => subscriptionApi.offerings(),
  history: (limit) => subscriptionApi.history({ limit }),
  async refresh(kind) {
    try {
      return (await (kind === 'restore' ? subscriptionApi.restore() : subscriptionApi.sync())).status;
    } catch (e) {
      // A server without a RevenueCat key can still give the stored status, which webhooks keep current.
      if (isApiError(e) && e.code === 'NOT_CONFIGURED' && e.status === 503) return subscriptionApi.status();
      throw e;
    }
  },
};
