import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Platform } from 'react-native';

import { queryKeys } from '@/services/query/client';
import type { SubscriptionPlan } from '@/types/api';
import { billingProvider } from '../../data/datasources/revenueCatService';
import { subscriptionService } from '../../data/repositories/subscriptionService';
import type { PaywallPlan, StorePackage } from '../../domain/models/subscription';
import { yearlySavingsPercent } from '../../domain/usecases/priceFormatter';

export function productIdFor(plan: SubscriptionPlan, os: string = Platform.OS): string | null {
  return os === 'android' ? plan.android_product_id : os === 'ios' ? plan.ios_product_id : null;
}

/** Joins backend plans with store packages by product id and works out comparable savings. */
export function buildPaywallPlans(plans: SubscriptionPlan[], packages: StorePackage[], eligibility: Record<string, boolean>, os: string = Platform.OS): PaywallPlan[] {
  const byProduct = new Map(packages.map((p) => [p.product.productId, p]));
  const out: PaywallPlan[] = plans
    .filter((p) => p.tier !== 'free')
    .map((plan) => {
      const id = productIdFor(plan, os);
      const pkg = id ? (byProduct.get(id) ?? null) : null;
      return { plan, tier: plan.tier, interval: plan.billing_interval, pkg, trialEligible: !!(pkg && eligibility[pkg.product.productId]), savingsPercent: null };
    });
  for (const p of out) {
    if (p.interval !== 'year') continue;
    const monthly = out.find((m) => m.tier === p.tier && m.interval === 'month');
    p.savingsPercent = yearlySavingsPercent(monthly?.pkg?.product, p.pkg?.product);
  }
  return out;
}

/** Plans from the backend, prices and trial eligibility from the store. */
export function useOfferings() {
  const provider = billingProvider();
  const storeUnavailable = provider.unavailableReason();
  const backend = useQuery({ queryKey: queryKeys.subscriptionOfferings, queryFn: () => subscriptionService.offerings(), staleTime: 5 * 60_000 });
  const canQueryStore = !storeUnavailable && !!backend.data?.billing.purchases_enabled;
  const store = useQuery({
    queryKey: queryKeys.storePackages(Platform.OS),
    queryFn: () => provider.getPackages(),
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
    queryFn: () => provider.trialEligibility(productIds),
    enabled: canQueryStore && productIds.length > 0,
    staleTime: 5 * 60_000,
    retry: 0,
  });
  const plans = useMemo(
    () => (backend.data ? buildPaywallPlans(backend.data.plans, store.data ?? [], trials.data ?? {}) : []),
    [backend.data, store.data, trials.data],
  );
  const freePlan = backend.data?.plans.find((p) => p.tier === 'free') ?? null;
  return {
    plans,
    freePlan,
    offerings: backend.data ?? null,
    storeUnavailable,
    purchasesEnabled: !!backend.data?.billing.purchases_enabled && !storeUnavailable,
    isLoading: backend.isPending || (canQueryStore && store.isPending),
    backendError: backend.error,
    storeError: store.error,
    refetch: () => Promise.all([backend.refetch(), canQueryStore ? store.refetch() : Promise.resolve()]),
  };
}
