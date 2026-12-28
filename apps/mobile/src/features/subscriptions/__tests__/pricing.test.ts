import { buildPaywallPlans } from '../domain/usecases/paywall';
import { effectiveMonthly, intervalName, isoPeriodLabel, pricePerInterval, savingsPercent, trialLabel } from '../domain/usecases/priceFormatter';
import { iosPackages, offerings, pkg, product } from '../test-fixtures';

describe('price formatting', () => {
  it('uses store price strings', () => {
    const p = product('nutriq_plus_monthly', 4.99);
    expect(pricePerInterval(p, 'month')).toBe('£4.99/month');
    expect(effectiveMonthly(p, 'month')).toBeNull();
    expect(effectiveMonthly(product('nutriq_plus_quarterly', 9.99), 'quarter')).toBe('£3.33/month');
  });

  it('only computes savings from two real prices in one currency', () => {
    const monthly = product('m', 4.99);
    expect(savingsPercent(monthly, product('y', 9.99), 'quarter')).toBe(33);
    expect(savingsPercent(monthly, product('y', 9.99, { currencyCode: 'USD' }), 'quarter')).toBeNull();
    expect(savingsPercent(null, product('y', 9.99), 'quarter')).toBeNull();
    expect(savingsPercent(monthly, product('y', 0), 'quarter')).toBeNull();
    // A longer plan that isn't cheaper is never shown as a saving.
    expect(savingsPercent(monthly, product('y', 14.97), 'quarter')).toBeNull();
    expect(savingsPercent(monthly, product('y', 20), 'quarter')).toBeNull();
  });

  it('shows a trial only when the store confirmed eligibility', () => {
    const p = product('y', 24.99, { introOffer: { kind: 'free_trial', priceString: '£0.00', periodLabel: '1 week' } });
    expect(trialLabel(p, false)).toBeNull();
    expect(trialLabel(p, true)).toBe('1 week free');
    expect(trialLabel(product('m', 4.99), true)).toBeNull();
  });

  it('names each plan length', () => {
    expect(pricePerInterval(product('w', 1.99), 'week')).toBe('£1.99/week');
    expect(pricePerInterval(product('q', 9.99), 'quarter')).toBe('£9.99/3 months');
    expect(intervalName('week')).toBe('7 days');
    expect(intervalName('quarter')).toBe('3 months');
  });

  it('labels ISO periods', () => {
    expect(isoPeriodLabel('P1W')).toBe('1 week');
    expect(isoPeriodLabel('P3M')).toBe('3 months');
    expect(isoPeriodLabel('bogus')).toBe('bogus');
  });
});

describe('buildPaywallPlans', () => {
  it('matches backend plans to store packages by platform product id', () => {
    const plans = buildPaywallPlans(offerings().plans, iosPackages(), { nutriq_premium_quarterly: true }, 'ios');
    expect(plans.map((p) => p.plan.code)).toEqual(['plus_weekly', 'plus_monthly', 'plus_quarterly', 'premium_monthly', 'premium_quarterly']);
    expect(plans.every((p) => p.pkg)).toBe(true);
    expect(plans.find((p) => p.plan.code === 'plus_quarterly')!.savingsPercent).toBe(33);
    expect(plans.find((p) => p.plan.code === 'plus_weekly')!.savingsPercent).toBeNull();
    expect(plans.find((p) => p.plan.code === 'premium_quarterly')!.trialEligible).toBe(true);
    expect(plans.find((p) => p.plan.code === 'premium_monthly')!.trialEligible).toBe(false);
  });

  it('uses Android base-plan ids and leaves plans the store lacks unpurchasable', () => {
    const plans = buildPaywallPlans(offerings().plans, [pkg(product('nutriq_plus:monthly', 4.99))], {}, 'android');
    expect(plans.find((p) => p.plan.code === 'plus_monthly')!.pkg).not.toBeNull();
    expect(plans.find((p) => p.plan.code === 'plus_quarterly')!.pkg).toBeNull();
    expect(plans.find((p) => p.plan.code === 'plus_quarterly')!.savingsPercent).toBeNull();
  });

  it('finds Test Store products on Android, and prefers Google Play when both exist', () => {
    const test = buildPaywallPlans(offerings().plans, iosPackages(), {}, 'android');
    expect(test.every((p) => p.pkg)).toBe(true);
    const both = buildPaywallPlans(offerings().plans, [...iosPackages(), pkg(product('nutriq_plus:monthly', 4.99))], {}, 'android');
    expect(both.find((p) => p.plan.code === 'plus_monthly')!.pkg!.product.productId).toBe('nutriq_plus:monthly');
  });
});
