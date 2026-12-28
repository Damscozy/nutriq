import type { SubscriptionStatus, SubscriptionStatusCode, SubscriptionStore, SubscriptionTier } from '@/types/api';

export const TIER_RANK: Record<SubscriptionTier, number> = { free: 0, plus: 1, premium: 2 };

export const ANDROID_PACKAGE = 'com.nutriq.app';

/** Whether the server reports paid access at the given tier or higher. */
export function hasTier(status: SubscriptionStatus | null | undefined, tier: SubscriptionTier): boolean {
  return !!status && status.has_premium_access && TIER_RANK[status.tier] >= TIER_RANK[tier];
}

export function hasEntitlement(status: SubscriptionStatus | null | undefined, code: string): boolean {
  return !!status?.entitlements.some((e) => e.code === code);
}

const STATUS_LABEL: Record<SubscriptionStatusCode, string> = {
  active: 'Active',
  trialing: 'Free trial',
  cancelled: 'Cancelled',
  grace_period: 'Payment problem',
  billing_issue: 'Payment problem',
  expired: 'Expired',
  revoked: 'Refunded',
};

export function statusLabel(status: SubscriptionStatus): string {
  if (status.tier === 'free' && status.status === 'active') return 'Free plan';
  return STATUS_LABEL[status.status] ?? status.status;
}

export function storeName(store: SubscriptionStore | null | undefined, platform: string): string {
  if (store === 'app_store') return 'the App Store';
  if (store === 'play_store') return 'Google Play';
  return platform === 'android' ? 'Google Play' : 'the App Store';
}

export function formatDate(iso: string | null | undefined, locale?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
}

/** One sentence about what happens next, built only from server fields. */
export function renewalText(s: SubscriptionStatus): string | null {
  const expires = formatDate(s.expires_at);
  const grace = formatDate(s.grace_period_expires_at);
  if (s.tier === 'free') {
    if (s.status === 'expired' && expires) return `Your subscription ended on ${expires}.`;
    if (s.status === 'revoked') return 'Your purchase was refunded, so paid features are off.';
    return null;
  }
  switch (s.status) {
    case 'trialing':
      return expires ? `Your free trial ends on ${expires}.${s.will_renew ? ' Your subscription starts then unless you cancel before.' : ''}` : null;
    case 'cancelled':
      return expires ? `Cancelled. You keep access until ${expires}.` : 'Cancelled.';
    case 'grace_period':
      return `We couldn't renew your subscription. Update your payment method${grace ? ` by ${grace}` : ''} to keep access.`;
    case 'billing_issue':
      return `We couldn't renew your subscription. Update your payment method${expires ? ` before ${expires}` : ''} to keep access.`;
    default:
      if (s.will_renew && expires) return `Renews on ${expires}.`;
      if (expires) return `Access until ${expires}.`;
      return null;
  }
}

/** The store's own subscription management page (the app can't cancel a store subscription itself). */
export function storeManagementUrl(platform: string, productId: string | null | undefined): string {
  if (platform === 'android') {
    const sku = productId?.split(':')[0];
    return sku
      ? `https://play.google.com/store/account/subscriptions?sku=${encodeURIComponent(sku)}&package=${ANDROID_PACKAGE}`
      : 'https://play.google.com/store/account/subscriptions';
  }
  return 'https://apps.apple.com/account/subscriptions';
}

/** Prefer the URL RevenueCat reports for this subscriber, then the platform default. */
export function managementUrl(status: SubscriptionStatus | null | undefined, platform: string): string {
  return status?.management_url || storeManagementUrl(platform, status?.product_id);
}

/** What a paid plan includes. The ones with a daily limit say so themselves. */
export function includedFeatures(s: SubscriptionStatus) {
  return s.entitlements.map((e) => ({ ...e, description: e.daily_limit ? '' : 'Included.' }));
}
