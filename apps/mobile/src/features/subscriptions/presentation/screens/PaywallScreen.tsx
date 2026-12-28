import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Mascot } from '@/components/ui/Mascot';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Sticker } from '@/components/ui/Sticker';
import { Text } from '@/components/ui/Text';
import { track } from '@/services/analytics/analytics';
import type { SubscriptionTier } from '@/types/api';
import { useTheme } from '@/theme';
import { PaywallHeader } from '../components/PaywallHeader';
import { PremiumBenefits } from '../components/PremiumBenefits';
import { PurchaseButton } from '../components/PurchaseButton';
import { RestorePurchasesButton } from '../components/RestorePurchasesButton';
import { SubscriptionPlanSelector } from '../components/SubscriptionPlanSelector';
import { useOfferings } from '../hooks/useOfferings';
import { useCheckPendingPurchase, usePurchase } from '../hooks/usePurchase';
import { useSubscription } from '../hooks/useSubscription';
import type { PaywallPlan, PaywallTrigger, PurchaseFailure, StoreUnavailableReason } from '../../domain/models/subscription';
import { legalUrls } from '../legal';
import { TRIGGER_LOOK } from '../look';
import { pricePerInterval } from '../../domain/usecases/priceFormatter';
import { storeName, TIER_RANK } from '../../domain/usecases/subscriptionHelpers';

const TRIGGERS: PaywallTrigger[] = ['profile', 'locked_feature', 'ai_limit', 'advanced_plan', 'progress_insights', 'progress_reports', 'after_days', 'manual'];

const HERO: Record<PaywallTrigger, { title: string; body: string }> = {
  profile: { title: 'Get more from NutriQ', body: 'Unlock deeper planning and insights built around your goals.' },
  locked_feature: { title: 'This is a subscription feature', body: 'Choose a plan to unlock it. You can cancel anytime.' },
  ai_limit: { title: 'You’ve used today’s AI messages', body: 'Upgrade for a bigger daily allowance with the nutrition assistant.' },
  advanced_plan: { title: 'Plan further ahead', body: 'Monthly plans and AI-built plans come with Plus and Premium.' },
  progress_insights: { title: 'Understand your progress', body: 'Get personal insights from your meals, water and weight.' },
  progress_reports: { title: 'See the whole month', body: 'Monthly progress reports are part of Premium.' },
  after_days: { title: 'Ready for more from NutriQ?', body: 'Plan further ahead and learn more from your meals. You can also stay on Free.' },
  manual: { title: 'NutriQ Plus and Premium', body: 'Pick the plan that fits how you eat.' },
};

const UNAVAILABLE: Record<StoreUnavailableReason | 'server', string> = {
  web: 'Subscriptions are sold through the App Store and Google Play. Open NutriQ on your phone to subscribe.',
  expo_go: 'Purchases need a NutriQ development or store build. They are not available in Expo Go.',
  no_key: 'Purchases are not set up in this build of the app yet.',
  not_configured: 'Purchases are not set up in this build of the app yet.',
  server: 'Subscriptions aren’t available right now because the server can’t confirm purchases yet.',
};

const FAILURE: Record<PurchaseFailure, string> = {
  network: 'We couldn’t reach the store. Check your connection and try again. You haven’t been charged.',
  not_allowed: 'Purchases aren’t allowed on this device or account (for example, Screen Time or parental controls).',
  product_unavailable: 'This plan isn’t available in your store right now. Try another plan or try again later.',
  store_problem: 'The store had a problem completing the purchase. If you were charged, use Restore purchases.',
  in_progress: 'A purchase is already in progress. Please wait for it to finish.',
  receipt_in_use: 'This store account’s subscription is linked to another NutriQ account. Sign in with that account, or contact support.',
  configuration: 'Purchases aren’t set up correctly in this build. Please try again later.',
  unknown: 'The purchase didn’t go through. You haven’t been charged. Please try again.',
};

function triggerParam(v: unknown): PaywallTrigger {
  return TRIGGERS.includes(v as PaywallTrigger) ? (v as PaywallTrigger) : 'manual';
}

function defaultTier(plans: PaywallPlan[], trigger: PaywallTrigger, minTier: SubscriptionTier): SubscriptionTier {
  if (trigger === 'progress_reports') return 'premium';
  const rec = plans.find((p) => p.plan.recommended && TIER_RANK[p.tier] >= TIER_RANK[minTier]);
  return rec?.tier ?? plans.find((p) => TIER_RANK[p.tier] >= TIER_RANK[minTier])?.tier ?? 'plus';
}

export function disclosureText(p: PaywallPlan, platform: string): string {
  const product = p.pkg!.product;
  const per = p.interval === 'year' ? 'year' : 'month';
  const store = storeName(null, platform);
  const account = platform === 'android' ? 'Google Play account' : 'Apple Account';
  const trial =
    p.trialEligible && product.introOffer
      ? product.introOffer.kind === 'free_trial'
        ? `Your ${product.introOffer.periodLabel} free trial starts today. After it ends you’ll be charged ${product.priceString} per ${per}. `
        : `You’ll pay ${product.introOffer.priceString} for ${product.introOffer.periodLabel}, then ${product.priceString} per ${per}. `
      : '';
  return (
    `${trial}NutriQ ${p.plan.tier_name} costs ${product.priceString} per ${per}, charged to your ${account} when you confirm. ` +
    `It renews automatically every ${per} unless you cancel at least 24 hours before the current period ends. ` +
    `Cancel anytime in ${store} subscription settings. Deleting the app does not cancel your subscription.`
  );
}

export function PaywallScreen() {
  const { fields, radii, spacing } = useTheme();
  const params = useLocalSearchParams<{ trigger?: string; upgrade?: string }>();
  const trigger = triggerParam(params.trigger);
  const sub = useSubscription();
  const offerings = useOfferings();
  const { purchase, result, phase, busy } = usePurchase(trigger);
  const pending = useCheckPendingPurchase();
  const status = sub.status;
  const minTier: SubscriptionTier = status?.has_premium_access && status.tier === 'plus' ? 'premium' : 'plus';
  const available = offerings.plans.filter((p) => TIER_RANK[p.tier] >= TIER_RANK[minTier]);
  const [tierChoice, setTierChoice] = useState<SubscriptionTier | null>(null);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const done = useRef(false);

  const tier = tierChoice ?? defaultTier(available, trigger, minTier);
  const inTier = available.filter((p) => p.tier === tier);
  const selected =
    inTier.find((p) => p.plan.code === selectedCode && p.pkg) ??
    inTier.find((p) => p.plan.recommended && p.pkg) ??
    inTier.find((p) => p.interval === 'year' && p.pkg) ??
    inTier.find((p) => p.pkg) ??
    null;

  useEffect(() => {
    track('paywall_viewed', { trigger, platform: Platform.OS });
  }, [trigger]);

  // Existing subscribers at the top tier see their subscription instead of a paywall.
  if (status?.has_premium_access && status.tier === 'premium') return <Redirect href="/subscriptions/manage" />;

  const close = () => {
    if (!done.current) track('paywall_dismissed', { trigger, platform: Platform.OS });
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/profile');
  };

  const buy = async () => {
    if (!selected) return;
    const r = await purchase(selected, status?.has_premium_access ? status.product_id : null);
    if (r?.kind === 'verified') {
      done.current = true;
      router.replace('/subscriptions/success');
    }
  };

  const unavailable = offerings.storeUnavailable ?? (offerings.offerings && !offerings.offerings.billing.purchases_enabled ? 'server' : null);
  const benefits = selected?.plan.features ?? inTier[0]?.plan.features ?? [];
  const look = TRIGGER_LOOK[trigger];
  const waiting = phase === 'awaiting_verification' || phase === 'store_pending';

  return (
    <Screen
      footer={
        <View style={{ gap: spacing.xs }}>
          <PurchaseButton plan={selected} phase={phase} disabled={!!unavailable || busy} onPress={() => void buy()} />
          {selected?.pkg ? (
            <Text variant="caption" tone="secondary" align="center">
              {disclosureText(selected, Platform.OS)}
            </Text>
          ) : null}
        </View>
      }>
      <PaywallHeader title={minTier === 'premium' ? 'Upgrade to Premium' : 'NutriQ plans'} onClose={close} />
      <View style={{ backgroundColor: fields[look.field], borderRadius: radii.xxl, padding: spacing.xl, gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center' }}>
          <Mascot size={120} mood="happy" reactTo={selected?.plan.code} />
          <Sticker name={look.sticker} size={60} tilt={10} />
        </View>
        <Text variant="h1" align="center" accessibilityRole="header">
          {HERO[trigger].title}
        </Text>
        <Text align="center">{HERO[trigger].body}</Text>
      </View>

      {offerings.isLoading || sub.isPending ? (
        <>
          <CardSkeleton />
          <CardSkeleton />
        </>
      ) : offerings.backendError && !offerings.offerings ? (
        <ErrorState error={offerings.backendError} title="We couldn’t load the plans" onRetry={() => void offerings.refetch()} />
      ) : (
        <>
          <PremiumBenefits features={benefits} title={`What you get with ${selected?.plan.tier_name ?? inTier[0]?.plan.tier_name ?? 'a plan'}`} />
          {unavailable ? (
            <Card style={{ gap: spacing.xs }}>
              <Text variant="bodyStrong">Purchases unavailable</Text>
              <Text tone="secondary">{UNAVAILABLE[unavailable]}</Text>
            </Card>
          ) : offerings.storeError ? (
            <ErrorState error={offerings.storeError} title="We couldn’t load prices from the store" onRetry={() => void offerings.refetch()} />
          ) : (
            <SubscriptionPlanSelector
              plans={available}
              tier={tier}
              onTier={(t) => {
                setTierChoice(t);
                setSelectedCode(null);
              }}
              selectedCode={selected?.plan.code ?? null}
              onSelect={(p) => {
                setSelectedCode(p.plan.code);
                track('subscription_plan_selected', { trigger, plan_code: p.plan.code, tier: p.tier, billing_interval: p.interval });
              }}
            />
          )}
          {offerings.freePlan && minTier === 'plus' ? (
            <Text variant="caption" tone="secondary">
              {status && !status.has_premium_access ? 'You’re on the Free plan. ' : ''}Free keeps the rule-based meal planner, food search, tracking and
              weekly progress.
            </Text>
          ) : null}
          {waiting ? (
            <Card tone="secondary" style={{ gap: spacing.sm }}>
              <Text variant="bodyStrong">{phase === 'store_pending' ? 'Payment pending' : 'Confirming your purchase'}</Text>
              <Text>
                {phase === 'store_pending'
                  ? 'The store is waiting for the payment to be approved (for example Ask to Buy or a pending payment method). Your plan unlocks once the store confirms it.'
                  : 'The store accepted your purchase and we’re confirming it. This can take a minute. You won’t be asked to pay again.'}
              </Text>
              <Button title="Check again" variant="secondary" size="sm" loading={pending.checking} onPress={() => void pending.check(selected?.tier ?? minTier)} />
            </Card>
          ) : null}
          {result?.kind === 'failed' ? (
            <Text tone="error" accessibilityLiveRegion="assertive">
              {FAILURE[result.reason]}
            </Text>
          ) : null}
          {result?.kind === 'cancelled' ? (
            <Text tone="secondary" accessibilityLiveRegion="polite">
              Purchase cancelled. You haven’t been charged.
            </Text>
          ) : null}
        </>
      )}

      <RestorePurchasesButton disabled={!!offerings.storeUnavailable || busy} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.md }}>
        <LegalLink label="Terms of Use" url={legalUrls.terms} />
        <LegalLink label="Privacy Policy" url={legalUrls.privacy} />
        <LegalLink label="Subscription Terms" url={legalUrls.subscriptionTerms} />
      </View>
      {selected?.pkg ? (
        <Text variant="caption" tone="secondary" align="center">
          {`Selected: ${selected.plan.tier_name}, ${pricePerInterval(selected.pkg.product, selected.interval)}`}
        </Text>
      ) : null}
    </Screen>
  );
}

function LegalLink({ label, url }: { label: string; url: string | null }) {
  if (!url) return null;
  return (
    <Text variant="caption" tone="primary" accessibilityRole="link" onPress={() => void Linking.openURL(url)}>
      {label}
    </Text>
  );
}
