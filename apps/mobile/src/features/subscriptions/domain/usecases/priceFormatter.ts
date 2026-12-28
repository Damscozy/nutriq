import type { BillingInterval } from '@/types/api';
import type { StoreProduct } from '../models/subscription';

/**
 * Price display helpers. Every amount shown comes from the store (localised price strings); nothing is hard-coded
 * and no discount is shown unless it can be computed from two real store prices in the same currency.
 */

export function intervalLabel(interval: BillingInterval): string {
  return interval === 'year' ? 'year' : interval === 'month' ? 'month' : '';
}

/** "£4.99/month". */
export function pricePerInterval(product: StoreProduct, interval: BillingInterval): string {
  const per = intervalLabel(interval);
  return per ? `${product.priceString}/${per}` : product.priceString;
}

/** The store's monthly equivalent for a yearly product ("£2.50/month"), or null when the store gives none. */
export function effectiveMonthly(product: StoreProduct, interval: BillingInterval): string | null {
  if (interval !== 'year' || !product.pricePerMonthString) return null;
  return `${product.pricePerMonthString}/month`;
}

/**
 * Percentage saved by the yearly plan against twelve monthly payments of the same tier. Returns null unless both
 * prices are positive store prices in the same currency and the yearly plan is actually cheaper by at least 1%.
 */
export function yearlySavingsPercent(monthly: StoreProduct | null | undefined, yearly: StoreProduct | null | undefined): number | null {
  if (!monthly || !yearly) return null;
  if (monthly.currencyCode !== yearly.currencyCode) return null;
  if (!(monthly.price > 0) || !(yearly.price > 0)) return null;
  const pct = Math.floor((1 - yearly.price / (monthly.price * 12)) * 100);
  return pct >= 1 && pct < 100 ? pct : null;
}

const UNIT_LABEL: Record<string, string> = { D: 'day', W: 'week', M: 'month', Y: 'year' };

/** "P1W" → "1 week", "P3M" → "3 months". Returns the input when it can't be parsed. */
export function isoPeriodLabel(period: string | null | undefined): string {
  const m = /^P(\d+)([DWMY])$/.exec(period ?? '');
  if (!m) return period ?? '';
  const n = Number(m[1]);
  const unit = UNIT_LABEL[m[2]!]!;
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

/** Trial wording, only when the store confirmed eligibility. */
export function trialLabel(product: StoreProduct, eligible: boolean): string | null {
  if (!eligible || !product.introOffer) return null;
  return product.introOffer.kind === 'free_trial'
    ? `${product.introOffer.periodLabel} free`
    : `${product.introOffer.priceString} for ${product.introOffer.periodLabel}`;
}
