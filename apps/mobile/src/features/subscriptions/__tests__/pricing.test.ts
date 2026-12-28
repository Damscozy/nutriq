import { buildPaywallPlans } from '../presentation/hooks/useOfferings';
import { effectiveMonthly, isoPeriodLabel, pricePerInterval, trialLabel, yearlySavingsPercent } from '../domain/usecases/priceFormatter';
import { iosPackages, offerings, pkg, product } from '../test-fixtures';

describe('price formatting', () => {
  it('uses store price strings', () => {
    const p = product('nutriq_plus_monthly', 4.99);
    expect(pricePerInterval(p, 'month')).toBe('£4.99/month');
    expect(effectiveMonthly(p, 'month')).toBeNull();
    expect(effectiveMonthly(product('nutriq_plus_yearly', 39.99), 'year')).toBe('£3.33/month');
  });

  it('only computes savings from two real prices in one currency', () => {
    const monthly = product('m', 4.99);
    expect(yearlySavingsPercent(monthly, product('y', 39.99))).toBe(33);
    expect(yearlySavingsPercent(monthly, product('y', 39.99, { currencyCode: 'USD' }))).toBeNull();
    expect(yearlySavingsPercent(null, product('y', 39.99))).toBeNull();
    expect(yearlySavingsPercent(monthly, product('y', 0))).toBeNull();
    // A yearly price that isn't cheaper is never shown as a saving.
    expect(yearlySavingsPercent(monthly, product('y', 59.88))).toBeNull();
    expect(yearlySavingsPercent(monthly, product('y', 70))).toBeNull();
  });

  it('shows a trial only when the store confirmed eligibility', () => {
    const p = product('y', 79.99, { introOffer: { kind: 'free_trial', priceString: '£0.00', periodLabel: '1 week' } });
    expect(trialLabel(p, false)).toBeNull();
    expect(trialLabel(p, true)).toBe('1 week free');
    expect(trialLabel(product('m', 4.99), true)).toBeNull();
  });

  it('labels ISO periods', () => {
    expect(isoPeriodLabel('P1W')).toBe('1 week');
    expect(isoPeriodLabel('P3M')).toBe('3 months');
    expect(isoPeriodLabel('bogus')).toBe('bogus');
  });
});

describe('buildPaywallPlans', () => {
  it('matches backend plans to store packages by platform product id', () => {
    const plans = buildPaywallPlans(offerings().plans, iosPackages(), { nutriq_premium_yearly: true }, 'ios');
    expect(plans.map((p) => p.plan.code)).toEqual(['plus_monthly', 'plus_yearly', 'premium_monthly', 'premium_yearly']);
    expect(plans.every((p) => p.pkg)).toBe(true);
    expect(plans.find((p) => p.plan.code === 'plus_yearly')!.savingsPercent).toBe(33);
    expect(plans.find((p) => p.plan.code === 'premium_yearly')!.trialEligible).toBe(true);
    expect(plans.find((p) => p.plan.code === 'premium_monthly')!.trialEligible).toBe(false);
  });

  it('uses Android base-plan ids and leaves plans the store lacks unpurchasable', () => {
    const plans = buildPaywallPlans(offerings().plans, [pkg(product('nutriq_plus:monthly', 4.99))], {}, 'android');
    expect(plans.find((p) => p.plan.code === 'plus_monthly')!.pkg).not.toBeNull();
    expect(plans.find((p) => p.plan.code === 'plus_yearly')!.pkg).toBeNull();
    expect(plans.find((p) => p.plan.code === 'plus_yearly')!.savingsPercent).toBeNull();
  });
});
