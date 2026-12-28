import type { BillingInterval, SubscriptionPlan, SubscriptionTier } from '@/types/api';

/** Where an upgrade prompt was opened from. Drives the paywall's headline. */
export type PaywallTrigger =
  | 'profile'
  | 'locked_feature'
  | 'ai_limit'
  | 'advanced_plan'
  | 'progress_insights'
  | 'progress_reports'
  | 'after_days'
  | 'manual';

/** A store product as the app needs it. Prices and currency always come from the store. */
export interface StoreProduct {
  productId: string;
  priceString: string;
  price: number;
  currencyCode: string;
  /** Store-localised monthly equivalent for longer periods (null for monthly products). */
  pricePerMonthString: string | null;
  pricePerMonth: number | null;
  /** ISO 8601 period, for example P1M or P1Y. */
  period: string | null;
  /** The product's introductory offer, if the store defines one. Shown only when the user is eligible. */
  introOffer: IntroOffer | null;
}

export interface IntroOffer {
  kind: 'free_trial' | 'intro_price';
  priceString: string;
  /** Human period such as "1 week" or "3 months". */
  periodLabel: string;
}

export interface StorePackage {
  identifier: string;
  product: StoreProduct;
  /** The SDK's package object, passed back unchanged when purchasing. */
  native: unknown;
}

export type PurchaseFailure =
  | 'network'
  | 'not_allowed'
  | 'product_unavailable'
  | 'store_problem'
  | 'in_progress'
  | 'receipt_in_use'
  | 'configuration'
  | 'unknown';

export type PurchaseOutcome =
  | { status: 'completed' }
  | { status: 'cancelled' }
  | { status: 'pending' }
  | { status: 'already_owned' }
  | { status: 'failed'; reason: PurchaseFailure };

/** Why the store can't be used on this build. */
export type StoreUnavailableReason = 'web' | 'expo_go' | 'no_key' | 'not_configured';

/** A plan from the backend joined with its store product (when the store offers it). */
export interface PaywallPlan {
  plan: SubscriptionPlan;
  tier: SubscriptionTier;
  interval: BillingInterval;
  pkg: StorePackage | null;
  /** True only when the store confirmed eligibility for the intro offer. */
  trialEligible: boolean;
  /** Savings against paying monthly for the same time in the same tier, when the prices are comparable. */
  savingsPercent: number | null;
}

export type PurchaseFlowResult =
  | { kind: 'verified' }
  | { kind: 'verification_pending' }
  | { kind: 'cancelled' }
  | { kind: 'store_pending' }
  | { kind: 'failed'; reason: PurchaseFailure };

/** How far a purchase has got on this phone. */
export type PurchasePhase = 'idle' | 'purchasing' | 'verifying' | 'awaiting_verification' | 'store_pending';
