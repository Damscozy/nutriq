import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import Purchases, {
  INTRO_ELIGIBILITY_STATUS,
  LOG_LEVEL,
  PURCHASES_ERROR_CODE,
  type PurchasesError,
  type PurchasesPackage,
  type PurchasesStoreProduct,
} from 'react-native-purchases';

import type { PurchaseFailure, PurchaseOutcome, StorePackage, StoreProduct, StoreUnavailableReason } from '../../domain/models/subscription';
import { isoPeriodLabel } from '../../domain/usecases/priceFormatter';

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

export function publicSdkKey(os: string = Platform.OS): string | null {
  const key = os === 'ios' ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY : os === 'android' ? process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY : undefined;
  return key && key.trim() ? key.trim() : null;
}

function toProduct(p: PurchasesStoreProduct): StoreProduct {
  let introOffer: StoreProduct['introOffer'] = null;
  const option = p.defaultOption;
  if (option?.freePhase) {
    introOffer = { kind: 'free_trial', priceString: option.freePhase.price.formatted, periodLabel: isoPeriodLabel(option.freePhase.billingPeriod.iso8601) };
  } else if (option?.introPhase) {
    introOffer = { kind: 'intro_price', priceString: option.introPhase.price.formatted, periodLabel: isoPeriodLabel(option.introPhase.billingPeriod.iso8601) };
  } else if (p.introPrice) {
    introOffer = {
      kind: p.introPrice.price === 0 ? 'free_trial' : 'intro_price',
      priceString: p.introPrice.priceString,
      periodLabel: isoPeriodLabel(p.introPrice.period),
    };
  }
  return {
    productId: p.identifier,
    priceString: p.priceString,
    price: p.price,
    currencyCode: p.currencyCode,
    pricePerMonthString: p.pricePerMonthString,
    pricePerMonth: p.pricePerMonth,
    period: p.subscriptionPeriod,
    introOffer,
  };
}

export function failureFor(code: string | undefined): PurchaseFailure {
  switch (code) {
    case PURCHASES_ERROR_CODE.NETWORK_ERROR:
    case PURCHASES_ERROR_CODE.OFFLINE_CONNECTION_ERROR:
    case PURCHASES_ERROR_CODE.PRODUCT_REQUEST_TIMED_OUT_ERROR:
      return 'network';
    case PURCHASES_ERROR_CODE.PURCHASE_NOT_ALLOWED_ERROR:
    case PURCHASES_ERROR_CODE.INSUFFICIENT_PERMISSIONS_ERROR:
      return 'not_allowed';
    case PURCHASES_ERROR_CODE.PRODUCT_NOT_AVAILABLE_FOR_PURCHASE_ERROR:
    case PURCHASES_ERROR_CODE.INELIGIBLE_ERROR:
      return 'product_unavailable';
    case PURCHASES_ERROR_CODE.STORE_PROBLEM_ERROR:
    case PURCHASES_ERROR_CODE.PURCHASE_INVALID_ERROR:
      return 'store_problem';
    case PURCHASES_ERROR_CODE.OPERATION_ALREADY_IN_PROGRESS_ERROR:
      return 'in_progress';
    case PURCHASES_ERROR_CODE.RECEIPT_ALREADY_IN_USE_ERROR:
    case PURCHASES_ERROR_CODE.RECEIPT_IN_USE_BY_OTHER_SUBSCRIBER_ERROR:
    case PURCHASES_ERROR_CODE.PURCHASE_BELONGS_TO_OTHER_USER:
      return 'receipt_in_use';
    case PURCHASES_ERROR_CODE.CONFIGURATION_ERROR:
    case PURCHASES_ERROR_CODE.INVALID_CREDENTIALS_ERROR:
      return 'configuration';
    default:
      return 'unknown';
  }
}

/** Maps an SDK purchase error to an outcome. Exported for tests. */
export function outcomeForError(e: unknown): PurchaseOutcome {
  const err = e as Partial<PurchasesError> & { userCancelled?: boolean };
  if (err?.userCancelled || err?.code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return { status: 'cancelled' };
  if (err?.code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return { status: 'pending' };
  if (err?.code === PURCHASES_ERROR_CODE.PRODUCT_ALREADY_PURCHASED_ERROR) return { status: 'already_owned' };
  return { status: 'failed', reason: failureFor(err?.code) };
}

class RevenueCatProvider implements BillingProvider {
  private configured = false;
  private currentUser: string | null = null;

  unavailableReason(): StoreUnavailableReason | null {
    if (Platform.OS !== 'ios' && Platform.OS !== 'android') return 'web';
    // Expo Go has no store billing; RevenueCat would run in a preview mode that never charges, so it is refused.
    if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return 'expo_go';
    if (!publicSdkKey()) return 'no_key';
    return null;
  }

  async identify(userId: string): Promise<void> {
    if (this.unavailableReason()) return;
    if (!this.configured) {
      if (__DEV__) await Purchases.setLogLevel(LOG_LEVEL.WARN);
      // The NutriQ user id is the App User ID, so webhooks and the REST API resolve to this account.
      Purchases.configure({ apiKey: publicSdkKey()!, appUserID: userId });
      this.configured = true;
      this.currentUser = userId;
      return;
    }
    if (this.currentUser !== userId) {
      await Purchases.logIn(userId);
      this.currentUser = userId;
    }
  }

  async reset(): Promise<void> {
    if (!this.configured || !this.currentUser) return;
    try {
      if (!(await Purchases.isAnonymous())) await Purchases.logOut();
    } finally {
      this.currentUser = null;
    }
  }

  private ensure(): void {
    const reason = this.unavailableReason();
    if (reason) throw Object.assign(new Error(`store unavailable: ${reason}`), { code: 'STORE_UNAVAILABLE' });
    if (!this.configured) throw Object.assign(new Error('store not configured'), { code: 'STORE_UNAVAILABLE' });
  }

  async getPackages(): Promise<StorePackage[]> {
    this.ensure();
    const offerings = await Purchases.getOfferings();
    const seen = new Set<string>();
    const out: StorePackage[] = [];
    const all: PurchasesPackage[] = [
      ...(offerings.current?.availablePackages ?? []),
      ...Object.values(offerings.all).flatMap((o) => o.availablePackages),
    ];
    for (const p of all) {
      if (seen.has(p.product.identifier)) continue;
      seen.add(p.product.identifier);
      out.push({ identifier: p.identifier, product: toProduct(p.product), native: p });
    }
    return out;
  }

  async trialEligibility(productIds: string[]): Promise<Record<string, boolean>> {
    this.ensure();
    if (productIds.length === 0) return {};
    if (Platform.OS === 'android') {
      // Google Play only returns offers the user is eligible for, so an offer on the default option is eligible.
      const pkgs = await this.getPackages();
      return Object.fromEntries(pkgs.filter((p) => productIds.includes(p.product.productId)).map((p) => [p.product.productId, !!p.product.introOffer]));
    }
    const res = await Purchases.checkTrialOrIntroductoryPriceEligibility(productIds);
    return Object.fromEntries(productIds.map((id) => [id, res[id]?.status === INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE]));
  }

  async purchase(pkg: StorePackage, opts?: { replaceProductId?: string | null }): Promise<PurchaseOutcome> {
    this.ensure();
    try {
      const old = opts?.replaceProductId?.split(':')[0];
      // On iOS, plans in one subscription group replace each other automatically.
      const change = Platform.OS === 'android' && old ? { oldProductIdentifier: old } : null;
      await Purchases.purchasePackage(pkg.native as PurchasesPackage, null, change);
      return { status: 'completed' };
    } catch (e) {
      return outcomeForError(e);
    }
  }

  async restore(): Promise<void> {
    this.ensure();
    await Purchases.restorePurchases();
  }

  async showManagement(): Promise<boolean> {
    if (Platform.OS !== 'ios' || !this.configured) return false;
    try {
      await Purchases.showManageSubscriptions();
      return true;
    } catch {
      return false;
    }
  }

  onChange(listener: () => void): () => void {
    if (!this.configured) return () => undefined;
    const l = () => listener();
    Purchases.addCustomerInfoUpdateListener(l);
    return () => {
      Purchases.removeCustomerInfoUpdateListener(l);
    };
  }
}

let provider: BillingProvider = new RevenueCatProvider();

export function billingProvider(): BillingProvider {
  return provider;
}

/** Tests replace the provider with a fake. */
export function setBillingProvider(p: BillingProvider): void {
  provider = p;
}
