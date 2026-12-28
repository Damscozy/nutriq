import { View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Pill } from '@/components/ui/Pill';
import { Text } from '@/components/ui/Text';
import type { SubscriptionStatus } from '@/types/api';
import { intervalName } from '../../domain/usecases/priceFormatter';
import { useTheme } from '@/theme';
import { renewalText, statusLabel } from '../../domain/usecases/subscriptionHelpers';

function tone(s: SubscriptionStatus): 'success' | 'warning' | 'error' | 'neutral' {
  if (s.status === 'grace_period' || s.status === 'billing_issue' || s.status === 'cancelled') return 'warning';
  if (s.status === 'revoked') return 'error';
  return s.has_premium_access ? 'success' : 'neutral';
}

export function SubscriptionStatusCard({ status }: { status: SubscriptionStatus }) {
  const { spacing } = useTheme();
  const interval = status.billing_interval ? intervalName(status.billing_interval) : null;
  const detail = renewalText(status);
  return (
    <Card style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm }}>
        <Text variant="h2">NutriQ {status.tier_name}</Text>
        <Pill label={statusLabel(status)} tone={tone(status)} />
      </View>
      {interval && status.has_premium_access ? <Text tone="secondary">{interval} plan</Text> : null}
      {detail ? <Text>{detail}</Text> : null}
      {status.environment === 'sandbox' ? (
        <Text variant="caption" tone="secondary">
          Test purchase (sandbox). No real payment was taken.
        </Text>
      ) : null}
    </Card>
  );
}
