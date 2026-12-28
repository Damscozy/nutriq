import type { BillingInterval } from '@/types/api';
import type { StoreProduct } from '../models/subscription';

/**
 * Price display helpers. Every amount shown comes from the store (localised price strings); nothing is hard-coded
 * and no discount is shown unless it can be computed from two real store prices in the same currency.
 */

const INTERVAL: Record<BillingInterval, { name: string; per: string; months: number }> = {
  none: { name: '', per: '', months: 0 },
  week: { name: '7 days', per: 'week', months: 0.25 },
  month: { name: 'Monthly', per: 'month', months: 1 },
  quarter: { name: '3 months', per: '3 months', months: 3 },
  year: { name: 'Yearly', per: 'year', months: 12 },
};

/** The plan's name on cards: "7 days", "Monthly", "3 months". */
export const intervalName = (interval: BillingInterval): string => INTERVAL[interval].name;

/** What follows "every" or "per": "week", "3 months". */
export const intervalLabel = (interval: BillingInterval): string => INTERVAL[interval].per;

/** Sorts the longest plan first. */
export const byLongest = (a: { interval: BillingInterval }, b: { interval: BillingInterval }): number => INTERVAL[b.interval].months - INTERVAL[a.interval].months;

/** "£4.99/month". */
export function pricePerInterval(product: StoreProduct, interval: BillingInterval): string {
  const per = intervalLabel(interval);
  return per ? `${product.priceString}/${per}` : product.priceString;
}

/** The store's monthly equivalent for a plan longer than a month ("£2.50/month"), or null when the store gives none. */
export function effectiveMonthly(product: StoreProduct, interval: BillingInterval): string | null {
  if (INTERVAL[interval].months <= 1 || !product.pricePerMonthString) return null;
  return `${product.pricePerMonthString}/month`;
}

/**
 * Percentage saved by a longer plan against paying monthly for the same time in the same tier. Returns null unless both
 * prices are positive store prices in the same currency and the longer plan is actually cheaper by at least 1%.
 */
export function savingsPercent(monthly: StoreProduct | null | undefined, longer: StoreProduct | null | undefined, interval: BillingInterval): number | null {
  const { months } = INTERVAL[interval];
  if (!monthly || !longer || months <= 1) return null;
  if (monthly.currencyCode !== longer.currencyCode) return null;
  if (!(monthly.price > 0) || !(longer.price > 0)) return null;
  const pct = Math.floor((1 - longer.price / (monthly.price * months)) * 100);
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
