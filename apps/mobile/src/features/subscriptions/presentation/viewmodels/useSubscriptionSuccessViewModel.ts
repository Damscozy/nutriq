import { router } from 'expo-router';

import { includedFeatures, renewalText } from '../../domain/usecases/subscriptionHelpers';
import { useSubscription } from '../queries';

export function useSubscriptionSuccessViewModel() {
  const { status } = useSubscription();
  return {
    state: {
      /** Null until the server confirms access: an unverified purchase is never congratulated. */
      confirmed: status?.has_premium_access
        ? {
            tierName: status.tier_name,
            message: `${status.is_trial ? 'Your free trial has started.' : 'Your subscription is active.'} ${renewalText(status) ?? ''}`,
            included: includedFeatures(status),
          }
        : null,
    },
    actions: {
      finish: () => {
        if (router.canDismiss()) router.dismissAll();
        else router.replace('/(tabs)');
      },
    },
  };
}
