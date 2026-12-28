import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform } from 'react-native';

import { legalUrls } from '@/config/legal';
import { track } from '@/services/analytics/analytics';
import type { SubscriptionTier } from '@/types/api';

import type { PaywallPlan } from '../../domain/models/subscription';
import { atLeast, choosePlan, defaultTier, disclosureText, FAILURE_TEXT, HEADLINE, isWaiting, lowestOffer, parseTrigger, purchaseLabel, UNAVAILABLE_TEXT } from '../../domain/usecases/paywall';
import { pricePerInterval } from '../../domain/usecases/priceFormatter';
import { useOfferings, useSubscription } from '../queries';
import { useCheckPendingPurchase, usePurchase } from './usePurchase';

const LEGAL_LINKS = [
  { label: 'Terms of Use', url: legalUrls.terms },
  { label: 'Privacy Policy', url: legalUrls.privacy },
  { label: 'Subscription Terms', url: legalUrls.subscriptionTerms },
].flatMap(({ label, url }) => (url ? [{ label, url }] : []));

export function usePaywallViewModel() {
  const trigger = parseTrigger(useLocalSearchParams<{ trigger?: string }>().trigger);
  const sub = useSubscription();
  const offerings = useOfferings();
  const { purchase, result, phase, busy } = usePurchase(trigger);
  const pending = useCheckPendingPurchase();
  const [tierChoice, setTierChoice] = useState<SubscriptionTier | null>(null);
  const [planChoice, setPlanChoice] = useState<string | null>(null);
  const bought = useRef(false);

  const { status } = sub;
  const minTier = lowestOffer(status);
  const plans = atLeast(offerings.plans, minTier);
  const tier = tierChoice ?? defaultTier(plans, trigger);
  const inTier = plans.filter((p) => p.tier === tier);
  const selected = choosePlan(inTier, planChoice);
  const shownPlan = (selected ?? inTier[0])?.plan;

  useEffect(() => {
    track('paywall_viewed', { trigger, platform: Platform.OS });
  }, [trigger]);

  return {
    state: {
      trigger,
      headline: HEADLINE[trigger],
      /** Subscribers at the top tier see their subscription instead. */
      alreadyPremium: !!status?.has_premium_access && status.tier === 'premium',
      title: minTier === 'premium' ? 'Upgrade to Premium' : 'NutriQ plans',
      loading: offerings.isLoading || sub.isPending,
      loadError: offerings.backendError,
      storeError: offerings.storeError,
      unavailableText: offerings.unavailable ? UNAVAILABLE_TEXT[offerings.unavailable] : null,
      plans,
      tier,
      selected,
      benefits: { title: `What you get with ${shownPlan?.tier_name ?? 'a plan'}`, features: shownPlan?.features ?? [] },
      freePlanNote:
        offerings.freePlan && minTier === 'plus'
          ? `${status && !status.has_premium_access ? 'You’re on the Free plan. ' : ''}Free keeps the rule-based meal planner, food search, tracking and weekly progress.`
          : null,
      waiting: isWaiting(phase) ? (phase === 'store_pending' ? ('payment' as const) : ('confirmation' as const)) : null,
      checking: pending.checking,
      failure: result?.kind === 'failed' ? FAILURE_TEXT[result.reason] : null,
      cancelled: result?.kind === 'cancelled',
      buyLabel: purchaseLabel(selected, phase),
      buying: busy,
      canBuy: !offerings.unavailable && !busy && !isWaiting(phase) && !!selected,
      canRestore: !offerings.storeUnavailable && !busy,
      disclosure: selected ? disclosureText(selected, Platform.OS) : null,
      selection: selected?.pkg ? `Selected: ${selected.plan.tier_name}, ${pricePerInterval(selected.pkg.product, selected.interval)}` : null,
      legalLinks: LEGAL_LINKS,
    },
    actions: {
      close: () => {
        if (!bought.current) track('paywall_dismissed', { trigger, platform: Platform.OS });
        if (router.canGoBack()) router.back();
        else router.replace('/(tabs)/profile');
      },
      retry: () => void offerings.refetch(),
      setTier: (t: SubscriptionTier) => {
        setTierChoice(t);
        setPlanChoice(null);
      },
      select: (p: PaywallPlan) => {
        setPlanChoice(p.plan.code);
        track('subscription_plan_selected', { trigger, plan_code: p.plan.code, tier: p.tier, billing_interval: p.interval });
      },
      checkAgain: () => void pending.check(selected?.tier ?? minTier),
      buy: async () => {
        if (!selected) return;
        const r = await purchase(selected, status?.has_premium_access ? status.product_id : null);
        if (r?.kind !== 'verified') return;
        bought.current = true;
        router.replace('/subscriptions/success');
      },
      openLink: (url: string) => void Linking.openURL(url),
    },
  };
}
