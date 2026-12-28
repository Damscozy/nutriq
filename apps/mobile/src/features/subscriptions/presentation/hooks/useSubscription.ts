import { useQuery } from '@tanstack/react-query';

import { queryKeys } from '@/services/query/client';
import { useSessionStore } from '@/stores/session-store';
import type { SubscriptionTier } from '@/types/api';
import { subscriptionService } from '../../data/repositories/subscriptionService';
import { hasEntitlement, hasTier } from '../../domain/usecases/subscriptionHelpers';

/**
 * The user's subscription as the server reports it. Refetched on focus and after purchases; a cached value is
 * only used for display, never to unlock a feature (the server enforces every entitlement on each request).
 */
export function useSubscription() {
  const signedIn = useSessionStore((s) => s.status === 'signedIn');
  const query = useQuery({
    queryKey: queryKeys.subscriptionStatus,
    queryFn: () => subscriptionService.status(),
    enabled: signedIn,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
  const status = query.data ?? null;
  return {
    ...query,
    status,
    isPremium: !!status?.has_premium_access,
    hasTier: (tier: SubscriptionTier) => hasTier(status, tier),
    hasEntitlement: (code: string) => hasEntitlement(status, code),
  };
}
