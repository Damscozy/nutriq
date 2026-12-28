import type { PurchaseOutcome, StorePackage, StoreUnavailableReason } from '../models/subscription';

/**
 * The billing provider boundary. Everything the app needs from a store SDK goes through this interface, so
 * RevenueCat can be swapped out and tests can use a fake. Only the public SDK key is used on the device; the
 * backend never trusts anything this layer reports and verifies purchases with RevenueCat itself.
 */
export interface BillingProvider {
  /** Null when purchases can run on this build, otherwise why not. */
  unavailableReason(): StoreUnavailableReason | null;
  /** Configures the SDK once and identifies the signed-in NutriQ user. */
  identify(userId: string): Promise<void>;
  /** Forgets the user (sign-out). */
  reset(): Promise<void>;
  getPackages(): Promise<StorePackage[]>;
  /** True per product only when the store confirms the user is eligible for its intro offer. */
  trialEligibility(productIds: string[]): Promise<Record<string, boolean>>;
  /** replaceProductId: the current store product when upgrading (Google Play needs it to replace, not stack). */
  purchase(pkg: StorePackage, opts?: { replaceProductId?: string | null }): Promise<PurchaseOutcome>;
  restore(): Promise<void>;
  /** Opens the platform's subscription management UI when the SDK supports it. Returns false otherwise. */
  showManagement(): Promise<boolean>;
  /** Called when the store reports a change (renewal, purchase on another device). Returns an unsubscribe. */
  onChange(listener: () => void): () => void;
}
