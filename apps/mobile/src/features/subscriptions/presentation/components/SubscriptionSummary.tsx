import { router } from 'expo-router';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { useSubscription } from '../hooks/useSubscription';
import { renewalText, statusLabel } from '../../domain/usecases/subscriptionHelpers';
import { openPaywall } from './UpgradePrompt';

/** Profile entry point: current plan and the way to manage or upgrade it. */
export function SubscriptionSummary() {
  const { spacing } = useTheme();
  const { status, isPending } = useSubscription();
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text variant="h2">Subscription</Text>
      {isPending && !status ? (
        <Skeleton height={20} />
      ) : status ? (
        <>
          <Text>
            NutriQ {status.tier_name} · {statusLabel(status)}
          </Text>
          {renewalText(status) ? <Text tone="secondary">{renewalText(status)}</Text> : null}
          {status.has_premium_access ? (
            <Button title="Manage subscription" variant="secondary" onPress={() => router.push('/subscriptions/manage')} />
          ) : (
            <>
              <Button title="See plans" onPress={() => openPaywall('profile')} />
              <Button title="Restore or view subscription" variant="ghost" onPress={() => router.push('/subscriptions/manage')} />
            </>
          )}
        </>
      ) : (
        <Text tone="secondary">We couldn’t load your subscription. Pull to refresh or try again later.</Text>
      )}
    </Card>
  );
}
