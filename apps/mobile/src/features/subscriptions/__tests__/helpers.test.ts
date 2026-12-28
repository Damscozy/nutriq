import { sanitize } from '@/services/analytics/analytics';
import { ApiError } from '@/core/domain/errors';
import { outcomeForError } from '../data/datasources/revenueCatService';
import { premiumStatus, status } from '../test-fixtures';
import { upgradeTriggerFor } from '../domain/usecases/upgradeErrors';
import { hasTier, managementUrl, renewalText, statusLabel, storeManagementUrl } from '../domain/usecases/subscriptionHelpers';

describe('subscription helpers', () => {
  it('trusts only server-reported access', () => {
    expect(hasTier(premiumStatus(), 'plus')).toBe(true);
    expect(hasTier(premiumStatus({ has_premium_access: false }), 'plus')).toBe(false);
    expect(hasTier(status(), 'plus')).toBe(false);
  });

  it('describes lifecycle states', () => {
    expect(statusLabel(status())).toBe('Free plan');
    expect(renewalText(premiumStatus())).toMatch(/^Renews on /);
    expect(renewalText(premiumStatus({ status: 'cancelled', will_renew: false }))).toMatch(/keep access until/);
    expect(renewalText(premiumStatus({ status: 'grace_period', grace_period_expires_at: '2027-01-01T00:00:00Z' }))).toMatch(/Update your payment method by/);
    expect(renewalText(premiumStatus({ status: 'trialing', is_trial: true }))).toMatch(/free trial ends/);
    expect(renewalText(status({ status: 'revoked' }))).toMatch(/refunded/);
  });

  it('links to the store, preferring the subscriber management URL', () => {
    expect(storeManagementUrl('ios', null)).toBe('https://apps.apple.com/account/subscriptions');
    expect(storeManagementUrl('android', 'nutriq_plus:monthly')).toBe(
      'https://play.google.com/store/account/subscriptions?sku=nutriq_plus&package=com.nutriq.app',
    );
    expect(managementUrl(premiumStatus({ management_url: 'https://example.test/manage' }), 'ios')).toBe('https://example.test/manage');
  });

  it('maps entitlement errors to paywall triggers', () => {
    expect(upgradeTriggerFor(new ApiError({ code: 'AI_LIMIT_REACHED', status: 429 }))).toBe('ai_limit');
    expect(upgradeTriggerFor(new ApiError({ code: 'PREMIUM_REQUIRED', status: 403, details: { entitlement: 'advanced_progress_reports' } }))).toBe(
      'progress_reports',
    );
    expect(upgradeTriggerFor(new ApiError({ code: 'NOT_FOUND', status: 404 }))).toBeNull();
    expect(upgradeTriggerFor(new Error('x'))).toBeNull();
  });
});

describe('store errors', () => {
  it('maps SDK errors to purchase outcomes', () => {
    expect(outcomeForError({ userCancelled: true })).toEqual({ status: 'cancelled' });
    expect(outcomeForError({ code: '1' })).toEqual({ status: 'cancelled' });
    expect(outcomeForError({ code: '20' })).toEqual({ status: 'pending' });
    expect(outcomeForError({ code: '6' })).toEqual({ status: 'already_owned' });
    expect(outcomeForError({ code: '10' })).toEqual({ status: 'failed', reason: 'network' });
    expect(outcomeForError({ code: '3' })).toEqual({ status: 'failed', reason: 'not_allowed' });
    expect(outcomeForError({ code: '7' })).toEqual({ status: 'failed', reason: 'receipt_in_use' });
    expect(outcomeForError(new Error('weird'))).toEqual({ status: 'failed', reason: 'unknown' });
  });
});

describe('analytics', () => {
  it('drops properties outside the allow-list', () => {
    const dirty = { plan_code: 'plus_monthly', weight_kg: 80, allergies: 'peanut', note: 'x'.repeat(100) } as never;
    expect(sanitize(dirty)).toEqual({ plan_code: 'plus_monthly' });
  });
});
