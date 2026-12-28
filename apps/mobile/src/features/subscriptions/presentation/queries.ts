import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Platform } from 'react-native';

import { useSessionStore } from '@/features/auth/presentation/state/session-store';
import { queryKeys } from '@/services/query/client';
import type { SubscriptionTier } from '@/types/api';

import { subscriptionUseCases } from '../di';
import { buildPaywallPlans } from '../domain/usecases/paywall';
import { hasEntitlement, hasTier } from '../domain/usecases/subscriptionHelpers';

/**
 * The user's subscription as the server reports it. Refetched on focus and after purchases; a cached value is
 * only used for display, never to unlock a feature (the server enforces every entitlement on each request).
 */
export function useSubscription() {
  const signedIn = useSessionStore((s) => s.status === 'signedIn');
  const query = useQuery({
    queryKey: queryKeys.subscriptionStatus,
    queryFn: () => subscriptionUseCases.status(),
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

export function useSubscriptionHistory(limit: number, enabled: boolean) {
  return useQuery({ queryKey: queryKeys.subscriptionHistory, queryFn: () => subscriptionUseCases.history(limit), enabled });
}

/** Plans from the backend, prices and trial eligibility from the store. */
export function useOfferings() {
  const storeUnavailable = subscriptionUseCases.storeUnavailable();
  const backend = useQuery({ queryKey: queryKeys.subscriptionOfferings, queryFn: () => subscriptionUseCases.offerings(), staleTime: 5 * 60_000 });
  const canQueryStore = !storeUnavailable && !!backend.data?.billing.purchases_enabled;
  const store = useQuery({
    queryKey: queryKeys.storePackages(Platform.OS),
    queryFn: () => subscriptionUseCases.storePackages(),
    enabled: canQueryStore,
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
    retry: 1,
  });
  const productIds = useMemo(
    () => (store.data ?? []).filter((p) => p.product.introOffer).map((p) => p.product.productId).sort(),
    [store.data],
  );
  const trials = useQuery({
    queryKey: queryKeys.trialEligibility(productIds.join(',')),
    queryFn: () => subscriptionUseCases.trialEligibility(productIds),
    enabled: canQueryStore && productIds.length > 0,
    staleTime: 5 * 60_000,
    retry: 0,
  });
  const plans = useMemo(
    () => (backend.data ? buildPaywallPlans(backend.data.plans, store.data ?? [], trials.data ?? {}, Platform.OS) : []),
    [backend.data, store.data, trials.data],
  );
  return {
    plans,
    freePlan: backend.data?.plans.find((p) => p.tier === 'free') ?? null,
    /** Why nothing can be bought: this build has no store, or the server cannot confirm purchases. */
    unavailable: storeUnavailable ?? (backend.data && !backend.data.billing.purchases_enabled ? ('server' as const) : null),
    storeUnavailable,
    isLoading: backend.isPending || (canQueryStore && store.isPending),
    backendError: backend.data ? null : backend.error,
    storeError: store.error,
    refetch: () => Promise.all([backend.refetch(), canQueryStore ? store.refetch() : Promise.resolve()]),
  };
}
