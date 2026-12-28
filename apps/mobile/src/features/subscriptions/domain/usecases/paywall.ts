import type { SubscriptionPlan, SubscriptionStatus, SubscriptionTier } from '@/types/api';

import type { PaywallPlan, PaywallTrigger, PurchaseFailure, PurchasePhase, StorePackage, StoreUnavailableReason } from '../models/subscription';
import { byLongest, intervalLabel, pricePerInterval, savingsPercent } from './priceFormatter';
import { storeName, TIER_RANK } from './subscriptionHelpers';

const DAY_MS = 24 * 60 * 60 * 1000;
const FREE_DAYS = 3;
export const PROMPT_COOLDOWN_MS = 3 * DAY_MS;

/** What the paywall says first, by what opened it. */
export const HEADLINE: Record<PaywallTrigger, { title: string; body: string }> = {
  profile: { title: 'Get more from NutriQ', body: 'Unlock deeper planning and insights built around your goals.' },
  locked_feature: { title: 'This is a subscription feature', body: 'Choose a plan to unlock it. You can cancel anytime.' },
  ai_limit: { title: 'You’ve used today’s AI messages', body: 'Upgrade for a bigger daily allowance with the nutrition assistant.' },
  advanced_plan: { title: 'Plan further ahead', body: 'Monthly plans and AI-built plans come with Plus and Premium.' },
  progress_insights: { title: 'Understand your progress', body: 'Get personal insights from your meals, water and weight.' },
  progress_reports: { title: 'See the whole month', body: 'Monthly progress reports are part of Premium.' },
  after_days: { title: 'Ready for more from NutriQ?', body: 'Plan further ahead and learn more from your meals. You can also stay on Free.' },
  manual: { title: 'NutriQ Plus and Premium', body: 'Pick the plan that fits how you eat.' },
};

export const UNAVAILABLE_TEXT: Record<StoreUnavailableReason | 'server', string> = {
  web: 'Subscriptions are sold through the App Store and Google Play. Open NutriQ on your phone to subscribe.',
  expo_go: 'Purchases need a NutriQ development or store build. They are not available in Expo Go.',
  no_key: 'Purchases are not set up in this build of the app yet.',
  not_configured: 'Purchases are not set up in this build of the app yet.',
  server: 'Subscriptions aren’t available right now because the server can’t confirm purchases yet.',
};

export const FAILURE_TEXT: Record<PurchaseFailure, string> = {
  network: 'We couldn’t reach the store. Check your connection and try again. You haven’t been charged.',
  not_allowed: 'Purchases aren’t allowed on this device or account (for example, Screen Time or parental controls).',
  product_unavailable: 'This plan isn’t available in your store right now. Try another plan or try again later.',
  store_problem: 'The store had a problem completing the purchase. If you were charged, use Restore purchases.',
  in_progress: 'A purchase is already in progress. Please wait for it to finish.',
  receipt_in_use: 'This store account’s subscription is linked to another NutriQ account. Sign in with that account, or contact support.',
  configuration: 'Purchases aren’t set up correctly in this build. Please try again later.',
  unknown: 'The purchase didn’t go through. You haven’t been charged. Please try again.',
};

export const parseTrigger = (v: unknown): PaywallTrigger => (typeof v === 'string' && Object.hasOwn(HEADLINE, v) ? (v as PaywallTrigger) : 'manual');

/** The lowest tier worth offering: someone on Plus can only go up. */
export const lowestOffer = (status: SubscriptionStatus | null): SubscriptionTier => (status?.has_premium_access && status.tier === 'plus' ? 'premium' : 'plus');

export const atLeast = (plans: PaywallPlan[], tier: SubscriptionTier): PaywallPlan[] => plans.filter((p) => TIER_RANK[p.tier] >= TIER_RANK[tier]);

/** The tier shown first among the plans on offer. */
export function defaultTier(offered: PaywallPlan[], trigger: PaywallTrigger): SubscriptionTier {
  if (trigger === 'progress_reports') return 'premium';
  return (offered.find((p) => p.plan.recommended) ?? offered[0])?.tier ?? 'plus';
}

/** The chosen plan, or the best one the store can sell: recommended, then the longest. */
export function choosePlan(inTier: PaywallPlan[], code: string | null): PaywallPlan | null {
  const sold = inTier.filter((p) => p.pkg).sort(byLongest);
  return sold.find((p) => p.plan.code === code) ?? sold.find((p) => p.plan.recommended) ?? sold[0] ?? null;
}

/** Store ids for a plan, best first. The RevenueCat Test Store uses the iOS ids on Android too; Google Play never has them. */
const productIdsFor = (plan: SubscriptionPlan, os: string): (string | null)[] =>
  os === 'android' ? [plan.android_product_id, plan.ios_product_id] : os === 'ios' ? [plan.ios_product_id] : [];

/** Joins backend plans with store packages by product id and works out comparable savings. */
export function buildPaywallPlans(plans: SubscriptionPlan[], packages: StorePackage[], eligibility: Record<string, boolean>, os: string): PaywallPlan[] {
  const byProduct = new Map(packages.map((p) => [p.product.productId, p]));
  const out: PaywallPlan[] = plans
    .filter((p) => p.tier !== 'free')
    .map((plan) => {
      const id = productIdsFor(plan, os).find((i) => i && byProduct.has(i));
      const pkg = id ? byProduct.get(id)! : null;
      return { plan, tier: plan.tier, interval: plan.billing_interval, pkg, trialEligible: !!(pkg && eligibility[pkg.product.productId]), savingsPercent: null };
    });
  for (const p of out) {
    const monthly = out.find((m) => m.tier === p.tier && m.interval === 'month');
    p.savingsPercent = savingsPercent(monthly?.pkg?.product, p.pkg?.product, p.interval);
  }
  return out;
}

/** What the person agrees to pay, in full, before the store opens. */
export function disclosureText(p: PaywallPlan, platform: string): string {
  const product = p.pkg!.product;
  const per = intervalLabel(p.interval);
  const account = platform === 'android' ? 'Google Play account' : 'Apple Account';
  let trial = '';
  if (p.trialEligible && product.introOffer) {
    trial =
      product.introOffer.kind === 'free_trial'
        ? `Your ${product.introOffer.periodLabel} free trial starts today. After it ends you’ll be charged ${product.priceString} per ${per}. `
        : `You’ll pay ${product.introOffer.priceString} for ${product.introOffer.periodLabel}, then ${product.priceString} per ${per}. `;
  }
  return (
    `${trial}NutriQ ${p.plan.tier_name} costs ${product.priceString} per ${per}, charged to your ${account} when you confirm. ` +
    `It renews automatically every ${per} unless you cancel at least 24 hours before the current period ends. ` +
    `Cancel anytime in ${storeName(null, platform)} subscription settings. Deleting the app does not cancel your subscription.`
  );
}

/** A purchase is waiting for the store or our server, so another one must not start. */
export const isWaiting = (phase: PurchasePhase): boolean => phase === 'awaiting_verification' || phase === 'store_pending';

export function purchaseLabel(plan: PaywallPlan | null, phase: PurchasePhase): string {
  if (phase === 'purchasing') return 'Opening the store…';
  if (phase === 'verifying') return 'Confirming your purchase…';
  if (isWaiting(phase)) return 'Waiting for confirmation';
  if (!plan?.pkg) return 'Choose a plan';
  if (plan.trialEligible && plan.pkg.product.introOffer?.kind === 'free_trial') return 'Start free trial';
  return `Subscribe for ${pricePerInterval(plan.pkg.product, plan.interval)}`;
}

/** Days of use before the paywall opens by itself. Anything that is not a number of days means the usual three. */
export function paywallAfterDays(raw: string | undefined): number {
  const n = raw?.trim() ? Number(raw) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : FREE_DAYS;
}

export const paywallDue = (createdAt: string, days: number, now = Date.now()): boolean => now - Date.parse(createdAt) >= days * DAY_MS;

export function restoreErrorMessage(e: unknown): string {
  const code = (e as { code?: string })?.code;
  if (code === 'STORE_UNAVAILABLE') return 'Purchases aren’t available on this device or build.';
  if (code === 'NETWORK_ERROR' || code === 'OFFLINE' || code === 'TIMEOUT' || code === '10' || code === '35') {
    return 'We couldn’t reach the store. Check your connection and try again.';
  }
  if (code === 'SERVICE_UNAVAILABLE') return 'We couldn’t confirm your purchases right now. Please try again shortly.';
  return 'We couldn’t restore your purchases. Please try again.';
}
