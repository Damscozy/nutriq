import { router } from 'expo-router';
import { Linking, Platform } from 'react-native';

import { track } from '@/services/analytics/analytics';

import { subscriptionUseCases } from '../../di';
import { formatDate, includedFeatures, managementUrl, storeName } from '../../domain/usecases/subscriptionHelpers';
import { openPaywall } from '../openPaywall';
import { useSubscription, useSubscriptionHistory } from '../queries';
import { useSubscriptionStore } from '../state/subscriptionStore';
import { useCheckPendingPurchase } from './usePurchase';

const HISTORY = 5;

export function useSubscriptionManagementViewModel() {
  const sub = useSubscription();
  const { status } = sub;
  const unconfirmed = useSubscriptionStore((s) => !!s.pendingPlanCode && ['awaiting_verification', 'store_pending', 'verifying'].includes(s.phase));
  const pending = useCheckPendingPurchase();
  const history = useSubscriptionHistory(HISTORY, !!status);
  const store = storeName(status?.store, Platform.OS);
  const paymentProblem = status?.status === 'grace_period' || status?.status === 'billing_issue';
  const paid = !!status?.has_premium_access;
  return {
    state: {
      status,
      loading: sub.isPending,
      error: sub.isError && !status ? sub.error : null,
      purchaseUnconfirmed: unconfirmed && !paid,
      checking: pending.checking,
      included: status && paid ? includedFeatures(status) : null,
      upgradeLabel: status && status.tier !== 'premium' ? (status.tier === 'plus' && paid ? 'Upgrade to Premium' : 'See plans') : null,
      /** Null when no store bills this subscription. */
      billedBy: status?.store === 'app_store' || status?.store === 'play_store' ? store : null,
      manageLabel: paymentProblem ? 'Update payment method' : `Manage in ${store}`,
      canRestore: !subscriptionUseCases.storeUnavailable(),
      history: (history.data?.items ?? []).map((h) => ({
        id: h.id,
        text: `${formatDate(h.effective_at)}: ${h.previous_tier ?? 'free'} → ${h.new_tier} (${h.new_status.replace('_', ' ')})`,
      })),
    },
    actions: {
      close: () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile')),
      retry: () => void sub.refetch(),
      checkAgain: () => void pending.check('plus'),
      upgrade: () => openPaywall('profile'),
      manage: async () => {
        track('subscription_management_opened', { tier: status?.tier, platform: Platform.OS });
        // iOS can show the system sheet; otherwise open the store's own page. Cancelling happens there, not in NutriQ.
        if (status?.store === 'app_store' && (await subscriptionUseCases.showStoreManagement())) return;
        await Linking.openURL(managementUrl(status, Platform.OS));
      },
    },
  };
}
