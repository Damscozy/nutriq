import { router } from 'expo-router';

import { renewalText, statusLabel } from '../../domain/usecases/subscriptionHelpers';
import { openPaywall } from '../openPaywall';
import { useSubscription } from '../queries';

export function useSubscriptionSummaryViewModel() {
  const { status, isPending } = useSubscription();
  return {
    state: {
      loading: isPending && !status,
      plan: status ? { label: `NutriQ ${status.tier_name} · ${statusLabel(status)}`, renewal: renewalText(status), paid: status.has_premium_access } : null,
    },
    actions: { manage: () => router.push('/subscriptions/manage'), seePlans: () => openPaywall('profile') },
  };
}
