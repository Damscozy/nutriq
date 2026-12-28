import type { SubscriptionOfferings, SubscriptionPlan, SubscriptionStatus } from '@/types/api';
import type { BillingProvider } from './domain/repositories/BillingProvider';
import type { PurchaseOutcome, StorePackage, StoreProduct } from './domain/models/subscription';

const feature = (code: string, name: string, daily_limit: number | null = null) => ({ code, name, description: `${name} description.`, daily_limit });

export function plan(over: Partial<SubscriptionPlan> & Pick<SubscriptionPlan, 'code' | 'tier' | 'billing_interval'>): SubscriptionPlan {
  const tierName = over.tier === 'premium' ? 'Premium' : over.tier === 'plus' ? 'Plus' : 'Free';
  const base = over.code.split('_')[0];
  const ios = over.tier === 'free' ? null : `nutriq_${over.code}`;
  const android = over.tier === 'free' ? null : `nutriq_${base}:${over.code.split('_')[1]}`;
  return {
    tier_name: tierName,
    tier_rank: over.tier === 'premium' ? 2 : over.tier === 'plus' ? 1 : 0,
    name: tierName,
    ios_product_id: ios,
    android_product_id: android,
    package_id: over.tier === 'free' ? null : over.code,
    recommended: false,
    is_current: false,
    features:
      over.tier === 'free'
        ? []
        : over.tier === 'plus'
          ? [feature('advanced_meal_plans', 'Monthly meal plans')]
          : [feature('advanced_meal_plans', 'Monthly meal plans'), feature('advanced_progress_reports', 'Monthly progress reports')],
    ...over,
  };
}

export function offerings(over: Partial<SubscriptionOfferings> = {}): SubscriptionOfferings {
  return {
    plans: [
      plan({ code: 'free', tier: 'free', billing_interval: 'none', is_current: true }),
      plan({ code: 'plus_weekly', tier: 'plus', billing_interval: 'week' }),
      plan({ code: 'plus_monthly', tier: 'plus', billing_interval: 'month' }),
      plan({ code: 'plus_quarterly', tier: 'plus', billing_interval: 'quarter' }),
      plan({ code: 'premium_monthly', tier: 'premium', billing_interval: 'month' }),
      plan({ code: 'premium_quarterly', tier: 'premium', billing_interval: 'quarter', recommended: true }),
    ],
    current_plan_code: 'free',
    current_tier: 'free',
    billing: { provider: 'revenuecat', purchases_enabled: true, sync_enabled: true },
    ...over,
  };
}

export function status(over: Partial<SubscriptionStatus> = {}): SubscriptionStatus {
  return {
    tier: 'free',
    tier_name: 'Free',
    status: 'active',
    has_premium_access: false,
    plan_code: null,
    billing_interval: null,
    product_id: null,
    store: null,
    period_type: null,
    is_trial: false,
    will_renew: false,
    started_at: null,
    expires_at: null,
    grace_period_expires_at: null,
    cancelled_at: null,
    billing_issue_at: null,
    refunded_at: null,
    environment: null,
    management_url: null,
    last_synced_at: null,
    entitlements: [],
    usage: {},
    billing: { provider: 'revenuecat', purchases_enabled: true, sync_enabled: true },
    ...over,
  };
}

export function premiumStatus(over: Partial<SubscriptionStatus> = {}): SubscriptionStatus {
  return status({
    tier: 'premium',
    tier_name: 'Premium',
    has_premium_access: true,
    plan_code: 'premium_quarterly',
    billing_interval: 'quarter',
    product_id: 'nutriq_premium_quarterly',
    store: 'app_store',
    will_renew: true,
    expires_at: '2027-12-11T00:00:00Z',
    entitlements: [{ code: 'advanced_meal_plans', name: 'Monthly meal plans', daily_limit: null }],
    ...over,
  });
}

export function product(productId: string, price: number, over: Partial<StoreProduct> = {}): StoreProduct {
  const quarterly = productId.includes('quarterly');
  return {
    productId,
    price,
    priceString: `£${price.toFixed(2)}`,
    currencyCode: 'GBP',
    pricePerMonth: quarterly ? Math.round((price / 3) * 100) / 100 : null,
    pricePerMonthString: quarterly ? `£${(price / 3).toFixed(2)}` : null,
    period: quarterly ? 'P3M' : productId.includes('weekly') ? 'P1W' : 'P1M',
    introOffer: null,
    ...over,
  };
}

export function pkg(p: StoreProduct): StorePackage {
  return { identifier: p.productId, product: p, native: { id: p.productId } };
}

export const iosPackages = (): StorePackage[] => [
  pkg(product('nutriq_plus_weekly', 1.99)),
  pkg(product('nutriq_plus_monthly', 4.99)),
  pkg(product('nutriq_plus_quarterly', 9.99)),
  pkg(product('nutriq_premium_monthly', 9.99)),
  pkg(product('nutriq_premium_quarterly', 24.99, { introOffer: { kind: 'free_trial', priceString: '£0.00', periodLabel: '3 days' } })),
];

export class FakeBilling implements BillingProvider {
  reason: ReturnType<BillingProvider['unavailableReason']> = null;
  packages: StorePackage[] = iosPackages();
  eligible: Record<string, boolean> = {};
  outcome: PurchaseOutcome = { status: 'completed' };
  purchases: { pkg: StorePackage; replace?: string | null }[] = [];
  identified: string[] = [];
  resolvePurchase: ((o: PurchaseOutcome) => void) | null = null;
  deferPurchase = false;
  restored = 0;

  unavailableReason() {
    return this.reason;
  }
  async identify(id: string) {
    this.identified.push(id);
  }
  async reset() {}
  async getPackages() {
    return this.packages;
  }
  async trialEligibility(ids: string[]) {
    return Object.fromEntries(ids.map((id) => [id, !!this.eligible[id]]));
  }
  purchase(p: StorePackage, opts?: { replaceProductId?: string | null }): Promise<PurchaseOutcome> {
    this.purchases.push({ pkg: p, replace: opts?.replaceProductId });
    if (this.deferPurchase) return new Promise((r) => (this.resolvePurchase = r));
    return Promise.resolve(this.outcome);
  }
  async restore() {
    this.restored++;
  }
  async showManagement() {
    return false;
  }
  onChange() {
    return () => undefined;
  }
}
