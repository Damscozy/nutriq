import type { SubscriptionStatus, SubscriptionTier } from '@/types/api';

import type { PurchaseFlowResult, StorePackage } from '../models/subscription';
import type { BillingProvider } from '../repositories/BillingProvider';
import type { SubscriptionRepository } from '../repositories/SubscriptionRepository';
import { hasTier } from './subscriptionHelpers';

type OnStatus = (s: SubscriptionStatus) => void;

export interface VerifyOptions {
  attempts?: number;
  intervalMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export interface PurchaseOptions extends VerifyOptions {
  /** Called once the store reports success, before the backend check starts. */
  onVerifying?: () => void;
  /** The current store product when upgrading an existing subscription. */
  replaceProductId?: string | null;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** `billing` is a function because tests replace the store. */
export function createSubscriptionUseCases(repo: SubscriptionRepository, billing: () => BillingProvider) {
  /**
   * Waits for the backend to confirm access. The store's success callback is never treated as proof: the backend
   * must report the tier after verifying with RevenueCat (sync) or receiving the webhook.
   */
  async function verify(tier: SubscriptionTier, onStatus: OnStatus, { attempts = 6, intervalMs = 2500, sleep = defaultSleep }: VerifyOptions = {}): Promise<boolean> {
    for (let i = 0; i < attempts; i++) {
      try {
        const status = await repo.refresh('sync');
        onStatus(status);
        if (hasTier(status, tier)) return true;
      } catch {
        // A failed check is retried; the purchase itself is safe in the store.
      }
      if (i < attempts - 1) await sleep(intervalMs);
    }
    return false;
  }

  return {
    status: () => repo.status(),
    offerings: () => repo.offerings(),
    history: (limit: number) => repo.history(limit),
    sync: () => repo.refresh('sync'),
    verify,

    storeUnavailable: () => billing().unavailableReason(),
    storePackages: () => billing().getPackages(),
    trialEligibility: (productIds: string[]) => billing().trialEligibility(productIds),
    identify: (userId: string) => billing().identify(userId),
    forgetUser: () => billing().reset(),
    onStoreChange: (listener: () => void) => billing().onChange(listener),
    showStoreManagement: () => billing().showManagement(),

    /** Buys a package and verifies it with the backend. */
    async purchase(pkg: StorePackage, tier: SubscriptionTier, onStatus: OnStatus, opts: PurchaseOptions = {}): Promise<PurchaseFlowResult> {
      const outcome = await billing().purchase(pkg, { replaceProductId: opts.replaceProductId });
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
          return (await verify(tier, onStatus, opts)) ? { kind: 'verified' } : { kind: 'verification_pending' };
      }
    },

    /** Restores store purchases to this account, then asks the backend what access that gives. */
    async restore(onStatus: OnStatus): Promise<SubscriptionStatus> {
      await billing().restore();
      const status = await repo.refresh('restore');
      onStatus(status);
      return status;
    },
  };
}
