import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Linking, Platform, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { track } from '@/services/analytics/analytics';
import { queryKeys } from '@/services/query/client';
import { useTheme } from '@/theme';
import { PremiumBenefits } from '../components/PremiumBenefits';
import { RestorePurchasesButton } from '../components/RestorePurchasesButton';
import { SubscriptionStatusCard } from '../components/SubscriptionStatusCard';
import { openPaywall } from '../components/UpgradePrompt';
import { useCheckPendingPurchase } from '../hooks/usePurchase';
import { useSubscription } from '../hooks/useSubscription';
import { billingProvider } from '../../data/datasources/revenueCatService';
import { subscriptionService } from '../../data/repositories/subscriptionService';
import { useSubscriptionStore } from '../state/subscriptionStore';
import { formatDate, managementUrl, storeName } from '../../domain/usecases/subscriptionHelpers';

export function SubscriptionManagementScreen() {
  const { spacing } = useTheme();
  const sub = useSubscription();
  const status = sub.status;
  const pendingPlan = useSubscriptionStore((s) => s.pendingPlanCode);
  const phase = useSubscriptionStore((s) => s.phase);
  const pending = useCheckPendingPurchase();
  const history = useQuery({ queryKey: queryKeys.subscriptionHistory, queryFn: () => subscriptionService.history(5), enabled: !!status });
  const store = storeName(status?.store, Platform.OS);
  const storeBilled = status?.store === 'app_store' || status?.store === 'play_store';

  const openManagement = async () => {
    track('subscription_management_opened', { tier: status?.tier, platform: Platform.OS });
    // iOS can show the system sheet; otherwise open the store's own page. Cancelling happens there, not in NutriQ.
    if (status?.store === 'app_store' && (await billingProvider().showManagement())) return;
    await Linking.openURL(managementUrl(status, Platform.OS));
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="h1" accessibilityRole="header">
          Subscription
        </Text>
        <Button title="Done" variant="ghost" size="sm" fullWidth={false} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile'))} />
      </View>
      {sub.isPending ? (
        <CardSkeleton />
      ) : sub.isError && !status ? (
        <ErrorState error={sub.error} onRetry={() => void sub.refetch()} />
      ) : status ? (
        <>
          <SubscriptionStatusCard status={status} />
          {pendingPlan && (phase === 'awaiting_verification' || phase === 'store_pending' || phase === 'verifying') && !status.has_premium_access ? (
            <Card tone="secondary" style={{ gap: spacing.sm }}>
              <Text variant="bodyStrong">Purchase waiting for confirmation</Text>
              <Text>We haven’t confirmed your latest purchase with the store yet. You won’t be asked to pay again.</Text>
              <Button title="Check again" size="sm" variant="secondary" loading={pending.checking} onPress={() => void pending.check('plus')} />
            </Card>
          ) : null}
          {status.has_premium_access ? (
            <PremiumBenefits title="Included in your plan" features={status.entitlements.map((e) => ({ ...e, description: e.daily_limit ? '' : 'Included.' }))} />
          ) : null}
          {status.tier !== 'premium' ? (
            <Button title={status.tier === 'plus' && status.has_premium_access ? 'Upgrade to Premium' : 'See plans'} onPress={() => openPaywall('profile')} />
          ) : null}
          {storeBilled ? (
            <Card style={{ gap: spacing.sm }}>
              <Text variant="h2">Manage or cancel</Text>
              <Text tone="secondary">
                Your subscription is billed by {store}. Change plans, update your payment method or cancel there. If you cancel, you keep access until the end of the
                period you paid for. Deleting the app does not cancel your subscription.
              </Text>
              <Button
                title={status.status === 'grace_period' || status.status === 'billing_issue' ? 'Update payment method' : `Manage in ${store}`}
                variant="secondary"
                onPress={() => void openManagement()}
              />
            </Card>
          ) : null}
          <RestorePurchasesButton disabled={!!billingProvider().unavailableReason()} />
          {history.data?.items.length ? (
            <Card style={{ gap: spacing.xs }}>
              <Text variant="h2">Recent changes</Text>
              {history.data.items.map((h) => (
                <Text key={h.id} variant="caption" tone="secondary">
                  {formatDate(h.effective_at)}: {h.previous_tier ?? 'free'} → {h.new_tier} ({h.new_status.replace('_', ' ')})
                </Text>
              ))}
            </Card>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}
