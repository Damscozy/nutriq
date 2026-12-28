import { View } from 'react-native';

import { Pill } from '@/components/ui/Pill';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import type { PaywallPlan } from '../../domain/models/subscription';
import { effectiveMonthly, intervalLabel, intervalName, pricePerInterval, trialLabel } from '../../domain/usecases/priceFormatter';

export function SubscriptionPlanCard({ item, selected, onPress }: { item: PaywallPlan; selected: boolean; onPress: () => void }) {
  const { colors, spacing, radii, elevation } = useTheme();
  const product = item.pkg?.product ?? null;
  const name = intervalName(item.interval);
  const price = product ? pricePerInterval(product, item.interval) : null;
  const monthly = product ? effectiveMonthly(product, item.interval) : null;
  const trial = product ? trialLabel(product, item.trialEligible) : null;
  const label = [
    `${item.plan.tier_name} ${name}`,
    price ?? 'Not available in your store right now',
    monthly ? `That's ${monthly}` : null,
    item.savingsPercent ? `Save ${item.savingsPercent}%` : null,
    trial,
  ]
    .filter(Boolean)
    .join('. ');
  return (
    <PressableScale
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled: !product }}
      accessibilityLabel={label}
      disabled={!product}
      onPress={onPress}
      style={[
        elevation.card,
        {
          borderRadius: radii.xl,
          borderWidth: 2.5,
          borderColor: selected ? colors.primary : colors.surface,
          backgroundColor: selected ? colors.secondary : colors.surface,
          padding: spacing.lg,
          gap: spacing.xs,
          opacity: product ? 1 : 0.6,
        },
      ]}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm }}>
        <Text variant="bodyStrong">{name}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {item.plan.recommended ? <Pill label="Best value" tone="success" /> : null}
          {item.savingsPercent ? <Pill label={`Save ${item.savingsPercent}%`} tone="info" /> : null}
        </View>
      </View>
      {price ? <Text variant="h1">{price}</Text> : <Text tone="secondary">Not available in your store right now</Text>}
      {monthly ? (
        <Text variant="caption" tone="secondary">
          {monthly}, billed every {intervalLabel(item.interval)}
        </Text>
      ) : null}
      {trial ? (
        <Text variant="caption" tone="primary">
          {trial}, then {price}
        </Text>
      ) : null}
    </PressableScale>
  );
}
