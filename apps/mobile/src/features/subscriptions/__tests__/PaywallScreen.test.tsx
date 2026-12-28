/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { renderWithProviders } from '@/test-utils/render';

const mockParams: { trigger?: string } = { trigger: 'ai_limit' };
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true), canDismiss: jest.fn(() => false), dismissAll: jest.fn() },
  Redirect: ({ href }: { href: string }) => {
    const { Text: T } = jest.requireActual('react-native');
    return <T>{`redirect:${href}`}</T>;
  },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/services/api/endpoints', () => ({
  subscriptionApi: { status: jest.fn(), sync: jest.fn(), restore: jest.fn(), offerings: jest.fn(), history: jest.fn(), entitlements: jest.fn() },
}));
jest.mock('@/components/ui/States', () => {
  const { Text: T } = jest.requireActual('react-native');
  return { CardSkeleton: () => <T>Loading</T>, Skeleton: () => <T>Loading</T>, ErrorState: ({ title }: { title?: string }) => <T>{title ?? 'Error'}</T> };
});
const mockTrack = jest.fn();
jest.mock('@/services/analytics/analytics', () => ({ track: (...a: unknown[]) => mockTrack(...a) }));

import { router } from 'expo-router';

import { subscriptionApi } from '@/services/api/endpoints';
import { useSessionStore } from '@/features/auth/presentation/state/session-store';
import { PaywallScreen } from '../presentation/screens/PaywallScreen';
import { SubscriptionManagementScreen } from '../presentation/screens/SubscriptionManagementScreen';
import { SubscriptionSuccessScreen } from '../presentation/screens/SubscriptionSuccessScreen';
import { setBillingProvider } from '../data/datasources/revenueCatService';
import { useSubscriptionStore } from '../presentation/state/subscriptionStore';
import { FakeBilling, offerings, premiumStatus, status } from '../test-fixtures';

const mockRouter = router as unknown as Record<'push' | 'replace' | 'back' | 'canGoBack', jest.Mock>;
const api = subscriptionApi as unknown as Record<'status' | 'sync' | 'restore' | 'offerings' | 'history', jest.Mock>;
let billing: FakeBilling;

beforeEach(() => {
  jest.clearAllMocks();
  mockRouter.canGoBack.mockReturnValue(true);
  Object.values(api).forEach((m) => m.mockReset());
  billing = new FakeBilling();
  setBillingProvider(billing);
  useSubscriptionStore.getState().reset();
  useSessionStore.setState({ status: 'signedIn', user: { id: 'u1' } as never });
  api.status.mockResolvedValue(status());
  api.offerings.mockResolvedValue(offerings());
  api.history.mockResolvedValue({ items: [], next_before: null });
  mockParams.trigger = 'ai_limit';
});

describe('PaywallScreen', () => {
  it('shows backend plans with store prices, context, benefits and the billing disclosure', async () => {
    await renderWithProviders(<PaywallScreen />);
    expect(await screen.findByLabelText('You’ve used today’s AI messages')).toBeTruthy();
    // The recommended Premium 3-month plan is preselected; prices come from the store.
    expect(screen.getByText('£24.99/3 months')).toBeTruthy();
    expect(screen.getByText('Save 16%')).toBeTruthy();
    expect(screen.getByText('Monthly progress reports')).toBeTruthy();
    expect(screen.getByText(/renews automatically every 3 months/)).toBeTruthy();
    expect(screen.getByText(/Deleting the app does not cancel your subscription/)).toBeTruthy();
    // Not eligible for the trial: no trial wording anywhere.
    expect(screen.queryByText(/free trial/i)).toBeNull();
    expect(screen.getByText('Subscribe for £24.99/3 months')).toBeTruthy();
    expect(mockTrack).toHaveBeenCalledWith('paywall_viewed', expect.objectContaining({ trigger: 'ai_limit' }));
  });

  it('offers the trial only when the store confirms eligibility', async () => {
    billing.eligible = { nutriq_premium_quarterly: true };
    await renderWithProviders(<PaywallScreen />);
    expect(await screen.findByText('Start free trial')).toBeTruthy();
    expect(screen.getByText(/3 days free trial starts today/)).toBeTruthy();
  });

  it('switches tiers and plans', async () => {
    await renderWithProviders(<PaywallScreen />);
    await fireEvent.press(await screen.findByText('Plus'));
    expect(screen.getByText('£9.99/3 months')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/^Plus Monthly/));
    expect(screen.getByText('Subscribe for £4.99/month')).toBeTruthy();
    expect(mockTrack).toHaveBeenCalledWith('subscription_plan_selected', expect.objectContaining({ plan_code: 'plus_monthly' }));
  });

  it('purchases once, and shows success only after the server confirms', async () => {
    billing.deferPurchase = true;
    api.sync.mockResolvedValue({ status: premiumStatus(), changed: true, restored: false });
    await renderWithProviders(<PaywallScreen />);
    const buy = await screen.findByText('Subscribe for £24.99/3 months');
    await fireEvent.press(buy);
    await fireEvent.press(buy); // a second tap while the store sheet is open
    expect(billing.purchases).toHaveLength(1);
    expect(mockRouter.replace).not.toHaveBeenCalled();
    await act(async () => billing.resolvePurchase!({ status: 'completed' }));
    expect(api.sync).toHaveBeenCalled();
    expect(mockRouter.replace).toHaveBeenCalledWith('/subscriptions/success');
    expect(mockTrack).toHaveBeenCalledWith('purchase_completed', expect.objectContaining({ plan_code: 'premium_quarterly' }));
  });

  it('keeps waiting (and blocks a second purchase) when the server has not confirmed', async () => {
    api.sync.mockResolvedValue({ status: status(), changed: false, restored: false });
    jest.useFakeTimers();
    await renderWithProviders(<PaywallScreen />);
    await fireEvent.press(await screen.findByText('Subscribe for £24.99/3 months'));
    for (let i = 0; i < 6; i++) await act(async () => jest.advanceTimersByTime(2600));
    jest.useRealTimers();
    expect(await screen.findByText('Confirming your purchase')).toBeTruthy();
    expect(screen.getByText('Waiting for confirmation')).toBeTruthy();
    await fireEvent.press(screen.getByText('Waiting for confirmation'));
    expect(billing.purchases).toHaveLength(1);
    expect(mockRouter.replace).not.toHaveBeenCalledWith('/subscriptions/success');
  });

  it('explains cancellations and failures without charging claims', async () => {
    billing.outcome = { status: 'cancelled' };
    await renderWithProviders(<PaywallScreen />);
    await fireEvent.press(await screen.findByText('Subscribe for £24.99/3 months'));
    expect(await screen.findByText('Purchase cancelled. You haven’t been charged.')).toBeTruthy();
    billing.outcome = { status: 'failed', reason: 'network' };
    await fireEvent.press(screen.getByText('Subscribe for £24.99/3 months'));
    expect(await screen.findByText(/couldn’t reach the store/)).toBeTruthy();
    expect(api.sync).not.toHaveBeenCalled();
  });

  it('does not sell when the server cannot verify purchases', async () => {
    api.offerings.mockResolvedValue(offerings({ billing: { provider: 'revenuecat', purchases_enabled: false, sync_enabled: false } }));
    await renderWithProviders(<PaywallScreen />);
    expect(await screen.findByText(/server can’t confirm purchases yet/)).toBeTruthy();
    expect(screen.getByText('Choose a plan')).toBeTruthy();
  });

  it('explains when the store is unavailable on this build', async () => {
    billing.reason = 'expo_go';
    await renderWithProviders(<PaywallScreen />);
    expect(await screen.findByText(/not available in Expo Go/)).toBeTruthy();
  });

  it('sends top-tier subscribers to their subscription instead', async () => {
    api.status.mockResolvedValue(premiumStatus());
    await renderWithProviders(<PaywallScreen />);
    expect(await screen.findByText('redirect:/subscriptions/manage')).toBeTruthy();
  });

  it('offers only Premium to Plus subscribers and replaces their current product', async () => {
    api.status.mockResolvedValue(premiumStatus({ tier: 'plus', tier_name: 'Plus', plan_code: 'plus_monthly', product_id: 'nutriq_plus_monthly' }));
    api.sync.mockResolvedValue({ status: premiumStatus(), changed: true, restored: false });
    await renderWithProviders(<PaywallScreen />);
    expect(await screen.findByText('Upgrade to Premium')).toBeTruthy();
    expect(screen.queryByText('£9.99/3 months')).toBeNull();
    await fireEvent.press(screen.getByText('Subscribe for £24.99/3 months'));
    await act(async () => undefined);
    expect(billing.purchases[0]!.replace).toBe('nutriq_plus_monthly');
  });

  it('restores purchases and reports the server result', async () => {
    api.restore.mockResolvedValue({ status: status(), changed: false, restored: false });
    await renderWithProviders(<PaywallScreen />);
    await fireEvent.press(await screen.findByText('Restore purchases'));
    expect(await screen.findByText('No active subscription was found for your store account.')).toBeTruthy();
    expect(billing.restored).toBe(1);
  });

  it('tracks a dismissal', async () => {
    await renderWithProviders(<PaywallScreen />);
    await fireEvent.press(await screen.findByLabelText('Close'));
    expect(mockTrack).toHaveBeenCalledWith('paywall_dismissed', expect.objectContaining({ trigger: 'ai_limit' }));
    expect(mockRouter.back).toHaveBeenCalled();
  });
});

describe('SubscriptionManagementScreen', () => {
  it('shows status, store management and never claims in-app cancellation', async () => {
    api.status.mockResolvedValue(premiumStatus({ status: 'cancelled', will_renew: false }));
    await renderWithProviders(<SubscriptionManagementScreen />);
    expect(await screen.findByText('NutriQ Premium')).toBeTruthy();
    expect(screen.getByText(/Cancelled\. You keep access until/)).toBeTruthy();
    expect(screen.getByText('Manage in the App Store')).toBeTruthy();
    expect(screen.getByText(/Deleting the app does not cancel/)).toBeTruthy();
    expect(screen.queryByText(/^Cancel subscription$/)).toBeNull();
  });

  it('asks for a payment update during a billing problem', async () => {
    api.status.mockResolvedValue(premiumStatus({ status: 'grace_period', grace_period_expires_at: '2027-01-01T00:00:00Z' }));
    await renderWithProviders(<SubscriptionManagementScreen />);
    expect(await screen.findByText('Update payment method')).toBeTruthy();
  });

  it('offers plans to free users', async () => {
    await renderWithProviders(<SubscriptionManagementScreen />);
    await fireEvent.press(await screen.findByText('See plans'));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/subscriptions/paywall', params: { trigger: 'profile' } });
  });
});

describe('SubscriptionSuccessScreen', () => {
  it('refuses to celebrate without server-confirmed access', async () => {
    await renderWithProviders(<SubscriptionSuccessScreen />);
    expect(await screen.findByText('redirect:/subscriptions/manage')).toBeTruthy();
  });

  it('shows the confirmed tier', async () => {
    api.status.mockResolvedValue(premiumStatus());
    await renderWithProviders(<SubscriptionSuccessScreen />);
    expect(await screen.findByLabelText('Welcome to NutriQ Premium')).toBeTruthy();
  });
});

// Keeps the Text import used when the Redirect mock is hoisted.
void Text;
