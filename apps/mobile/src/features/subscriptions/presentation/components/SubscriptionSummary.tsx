import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';

import { useSubscriptionSummaryViewModel } from '../viewmodels/useSubscriptionSummaryViewModel';

/** Profile entry point: current plan and the way to manage or upgrade it. */
export function SubscriptionSummary() {
  const { spacing } = useTheme();
  const { state, actions } = useSubscriptionSummaryViewModel();
  const { plan } = state;
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text variant="h2">Subscription</Text>
      {state.loading ? (
        <Skeleton height={20} />
      ) : plan ? (
        <>
          <Text>{plan.label}</Text>
          {plan.renewal ? <Text tone="secondary">{plan.renewal}</Text> : null}
          {plan.paid ? (
            <Button title="Manage subscription" variant="secondary" onPress={actions.manage} />
          ) : (
            <>
              <Button title="See plans" onPress={actions.seePlans} />
              <Button title="Restore or view subscription" variant="ghost" onPress={actions.manage} />
            </>
          )}
        </>
      ) : (
        <Text tone="secondary">We couldn’t load your subscription. Pull to refresh or try again later.</Text>
      )}
    </Card>
  );
}
