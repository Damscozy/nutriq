/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
jest.mock('@/services/api/endpoints', () => ({
  subscriptionApi: { status: jest.fn(), sync: jest.fn(), restore: jest.fn(), offerings: jest.fn(), history: jest.fn(), entitlements: jest.fn() },
}));

import { subscriptionApi } from '@/services/api/endpoints';
import { ApiError } from '@/core/domain/errors';
import { purchaseAndVerify, restoreAndVerify } from '../domain/usecases/purchaseService';
import { FakeBilling, iosPackages, premiumStatus, status } from '../test-fixtures';

const api = subscriptionApi as unknown as Record<'status' | 'sync' | 'restore', jest.Mock>;
const fast = { attempts: 3, intervalMs: 0, sleep: async () => undefined };

beforeEach(() => Object.values(api).forEach((m) => m.mockReset()));

describe('purchaseAndVerify', () => {
  const premium = iosPackages()[3]!;

  it('does not grant anything for cancelled, pending or failed purchases', async () => {
    const billing = new FakeBilling();
    for (const [outcome, kind] of [
      [{ status: 'cancelled' }, 'cancelled'],
      [{ status: 'pending' }, 'store_pending'],
      [{ status: 'failed', reason: 'network' }, 'failed'],
    ] as const) {
      billing.outcome = outcome;
      expect((await purchaseAndVerify(premium, 'premium', jest.fn(), fast, billing)).kind).toBe(kind);
    }
    expect(api.sync).not.toHaveBeenCalled();
  });

  it('reports success only after the backend confirms the tier', async () => {
    const billing = new FakeBilling();
    api.sync.mockResolvedValueOnce({ status: status(), changed: false, restored: false }).mockResolvedValueOnce({ status: premiumStatus(), changed: true, restored: false });
    const onStatus = jest.fn();
    const verifying = jest.fn();
    const r = await purchaseAndVerify(premium, 'premium', onStatus, { ...fast, onVerifying: verifying }, billing);
    expect(r.kind).toBe('verified');
    expect(verifying).toHaveBeenCalledTimes(1);
    expect(api.sync).toHaveBeenCalledTimes(2);
    expect(onStatus).toHaveBeenLastCalledWith(expect.objectContaining({ tier: 'premium' }));
  });

  it('stays pending when the backend never confirms (client success alone is not trusted)', async () => {
    const billing = new FakeBilling();
    api.sync.mockResolvedValue({ status: status(), changed: false, restored: false });
    expect((await purchaseAndVerify(premium, 'premium', jest.fn(), fast, billing)).kind).toBe('verification_pending');
    expect(api.sync).toHaveBeenCalledTimes(3);
  });

  it('a Plus subscription does not satisfy a Premium purchase', async () => {
    api.sync.mockResolvedValue({ status: premiumStatus({ tier: 'plus', tier_name: 'Plus' }), changed: true, restored: false });
    expect((await purchaseAndVerify(premium, 'premium', jest.fn(), fast, new FakeBilling())).kind).toBe('verification_pending');
  });

  it('falls back to webhook-updated status when server sync is not configured', async () => {
    api.sync.mockRejectedValue(new ApiError({ code: 'NOT_CONFIGURED', status: 503 }));
    api.status.mockResolvedValue(premiumStatus());
    expect((await purchaseAndVerify(premium, 'premium', jest.fn(), fast, new FakeBilling())).kind).toBe('verified');
  });

  it('treats an already-owned product as a restore to verify', async () => {
    const billing = new FakeBilling();
    billing.outcome = { status: 'already_owned' };
    api.sync.mockResolvedValue({ status: premiumStatus(), changed: false, restored: false });
    expect((await purchaseAndVerify(premium, 'premium', jest.fn(), fast, billing)).kind).toBe('verified');
  });

  it('passes the current product when upgrading', async () => {
    const billing = new FakeBilling();
    api.sync.mockResolvedValue({ status: premiumStatus(), changed: true, restored: false });
    await purchaseAndVerify(premium, 'premium', jest.fn(), { ...fast, replaceProductId: 'nutriq_plus:monthly' }, billing);
    expect(billing.purchases[0]!.replace).toBe('nutriq_plus:monthly');
  });
});

describe('restoreAndVerify', () => {
  it('restores through the store, then asks the backend', async () => {
    const billing = new FakeBilling();
    api.restore.mockResolvedValue({ status: premiumStatus(), changed: true, restored: true });
    const s = await restoreAndVerify(jest.fn(), billing);
    expect(billing.restored).toBe(1);
    expect(s.has_premium_access).toBe(true);
  });
});
