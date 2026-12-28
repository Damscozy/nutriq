import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PageHead } from '@/components/ui/PageHead';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { PremiumBenefits } from '../components/PremiumBenefits';
import { RestorePurchasesButton } from '../components/RestorePurchasesButton';
import { SubscriptionStatusCard } from '../components/SubscriptionStatusCard';
import { useSubscriptionManagementViewModel } from '../viewmodels/useSubscriptionManagementViewModel';

export function SubscriptionManagementScreen() {
  const { spacing } = useTheme();
  const { state, actions } = useSubscriptionManagementViewModel();
  const { status } = state;

  return (
    <Screen
      top={
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <Button title="Done" variant="secondary" size="sm" fullWidth={false} onPress={actions.close} />
        </View>
      }>
      <PageHead title="Subscription" note="Your plan, and where it is billed." field="yolk" sticker="wallet" />
      {state.loading ? (
        <CardSkeleton />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={actions.retry} />
      ) : status ? (
        <>
          <SubscriptionStatusCard status={status} />
          {state.purchaseUnconfirmed ? (
            <Card tone="secondary" style={{ gap: spacing.sm }}>
              <Text variant="bodyStrong">Purchase waiting for confirmation</Text>
              <Text>We haven’t confirmed your latest purchase with the store yet. You won’t be asked to pay again.</Text>
              <Button title="Check again" size="sm" variant="secondary" loading={state.checking} onPress={actions.checkAgain} />
            </Card>
          ) : null}
          {state.included ? <PremiumBenefits title="Included in your plan" features={state.included} /> : null}
          {state.upgradeLabel ? <Button title={state.upgradeLabel} onPress={actions.upgrade} /> : null}
          {state.billedBy ? (
            <Card style={{ gap: spacing.sm }}>
              <Text variant="h2">Manage or cancel</Text>
              <Text tone="secondary">
                Your subscription is billed by {state.billedBy}. Change plans, update your payment method or cancel there. If you cancel, you keep access until the end of the
                period you paid for. Deleting the app does not cancel your subscription.
              </Text>
              <Button
                title={state.manageLabel}
                variant="secondary"
                onPress={() => void actions.manage()}
              />
            </Card>
          ) : null}
          <RestorePurchasesButton disabled={!state.canRestore} />
          {state.history.length > 0 ? (
            <Card style={{ gap: spacing.xs }}>
              <Text variant="h2">Recent changes</Text>
              {state.history.map((h) => (
                <Text key={h.id} variant="caption" tone="secondary">
                  {h.text}
                </Text>
              ))}
            </Card>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}
