/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { act, renderHook } from '@testing-library/react-native';

let mockPath = '/';
const mockStatus = { status: { has_premium_access: false } as { has_premium_access: boolean } | null };
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, usePathname: () => mockPath }));
jest.mock('@/hooks/useToday', () => ({ useToday: () => '2026-12-27' }));
const mockFlags = { isPending: false, data: undefined as { flags: Record<string, boolean>; experiments: object } | undefined };
jest.mock('@/features/experiments/presentation/queries', () => ({ useFlags: () => mockFlags }));
jest.mock('../presentation/queries', () => ({ useSubscription: () => mockStatus }));

import { router } from 'expo-router';

import { useSessionStore } from '@/features/auth/presentation/state/session-store';
import { paywallAfterDays, paywallDue } from '../domain/usecases/paywall';
import { useAutoPaywall } from '../presentation/viewmodels/useAutoPaywall';
import { useSubscriptionStore } from '../presentation/state/subscriptionStore';

const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000 - 1000).toISOString();
const opened = () => (router.push as jest.Mock).mock.calls.length;

beforeEach(async () => {
  jest.clearAllMocks();
  mockPath = '/';
  mockStatus.status = { has_premium_access: false };
  Object.assign(mockFlags, { isPending: false, data: undefined });
  await act(async () => {
    await useSubscriptionStore.persist.rehydrate();
    useSubscriptionStore.getState().reset();
    useSessionStore.setState({ user: { id: 'u1', created_at: daysAgo(3) } as never });
  });
});

describe('automatic paywall', () => {
  it('reads the test override and falls back to 3 days', () => {
    expect([undefined, '', 'soon', '-1', '0', '7'].map((v) => paywallAfterDays(v ?? ''))).toEqual([3, 3, 3, 3, 0, 7]);
    expect(paywallDue('2026-12-24T12:00:00Z', 3, Date.parse('2026-12-27T11:59:59Z'))).toBe(false);
    expect(paywallDue('2026-12-24T12:00:00Z', 3, Date.parse('2026-12-27T12:00:00Z'))).toBe(true);
  });

  it('opens once for a free user after 3 days, not again on the next launch', async () => {
    const first = await renderHook(() => useAutoPaywall());
    expect(router.push).toHaveBeenCalledWith({ pathname: '/subscriptions/paywall', params: { trigger: 'after_days' } });
    await first.unmount();
    await renderHook(() => useAutoPaywall());
    expect(opened()).toBe(1);
  });

  it.each([
    ['a newer account', () => useSessionStore.setState({ user: { id: 'u1', created_at: daysAgo(2) } as never })],
    ['a subscriber', () => (mockStatus.status = { has_premium_access: true })],
    ['an unknown subscription', () => (mockStatus.status = null)],
    ['a switched-off paywall', () => (mockFlags.data = { flags: { 'feature.auto_paywall': false }, experiments: {} })],
    ['switches still loading', () => (mockFlags.isPending = true)],
    ['another screen', () => (mockPath = '/meal/1')],
  ])('stays closed for %s', async (_name, arrange) => {
    await act(async () => void arrange());
    await renderHook(() => useAutoPaywall());
    expect(opened()).toBe(0);
  });
});
