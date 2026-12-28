import type { SubscriptionStatus, SubscriptionTier } from '@/types/api';
import type { PurchaseFlowResult, StorePackage } from '../models/subscription';
import { TIER_RANK } from './subscriptionHelpers';
import { billingProvider, type BillingProvider } from '../../data/datasources/revenueCatService';
import { subscriptionService } from '../../data/repositories/subscriptionService';

export interface VerifyOptions {
  attempts?: number;
  intervalMs?: number;
  sleep?: (ms: number) => Promise<void>;
  /** Called once the store reports success, before the backend check starts. */
  onVerifying?: () => void;
  /** The current store product when upgrading an existing subscription. */
  replaceProductId?: string | null;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** True when the server grants at least the purchased tier. */
export function grants(status: SubscriptionStatus, tier: SubscriptionTier): boolean {
  return status.has_premium_access && TIER_RANK[status.tier] >= TIER_RANK[tier];
}

/**
 * Waits for the backend to confirm access. The store's success callback is never treated as proof: the backend
 * must report the tier after verifying with RevenueCat (sync) or receiving the webhook.
 */
export async function verifyWithBackend(
  tier: SubscriptionTier,
  onStatus: (s: SubscriptionStatus) => void,
  { attempts = 6, intervalMs = 2500, sleep = defaultSleep }: VerifyOptions = {},
  kind: 'sync' | 'restore' = 'sync',
): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    try {
      const { status } = await subscriptionService.refresh(kind);
      onStatus(status);
      if (grants(status, tier)) return true;
    } catch {
      // A failed check is retried; the purchase itself is safe in the store.
    }
    if (i < attempts - 1) await sleep(intervalMs);
  }
  return false;
}

/** Buys a package and verifies it with the backend. */
export async function purchaseAndVerify(
  pkg: StorePackage,
  tier: SubscriptionTier,
  onStatus: (s: SubscriptionStatus) => void,
  opts: VerifyOptions = {},
  provider: BillingProvider = billingProvider(),
): Promise<PurchaseFlowResult> {
  const outcome = await provider.purchase(pkg, { replaceProductId: opts.replaceProductId });
  switch (outcome.status) {
    case 'cancelled':
      return { kind: 'cancelled' };
    case 'pending':
      return { kind: 'store_pending' };
    case 'failed':
      return { kind: 'failed', reason: outcome.reason };
    case 'completed':
    case 'already_owned':
      opts.onVerifying?.();
      return (await verifyWithBackend(tier, onStatus, opts)) ? { kind: 'verified' } : { kind: 'verification_pending' };
  }
}

/** Restores store purchases to this account, then asks the backend what access that gives. */
export async function restoreAndVerify(
  onStatus: (s: SubscriptionStatus) => void,
  provider: BillingProvider = billingProvider(),
): Promise<SubscriptionStatus> {
  await provider.restore();
  const { status } = await subscriptionService.refresh('restore');
  onStatus(status);
  return status;
}
