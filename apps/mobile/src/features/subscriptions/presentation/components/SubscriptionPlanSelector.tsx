import { View } from 'react-native';

import { Chip } from '@/components/ui/Chip';
import type { SubscriptionTier } from '@/types/api';
import { useTheme } from '@/theme';
import type { PaywallPlan } from '../../domain/models/subscription';
import { SubscriptionPlanCard } from './SubscriptionPlanCard';

export function SubscriptionPlanSelector({
  plans,
  tier,
  onTier,
  selectedCode,
  onSelect,
}: {
  plans: PaywallPlan[];
  tier: SubscriptionTier;
  onTier: (t: SubscriptionTier) => void;
  selectedCode: string | null;
  onSelect: (p: PaywallPlan) => void;
}) {
  const { spacing } = useTheme();
  const tiers = [...new Map(plans.map((p) => [p.tier, p.plan.tier_name])).entries()];
  const shown = plans.filter((p) => p.tier === tier).sort((a, b) => (a.interval === 'year' ? -1 : 1) - (b.interval === 'year' ? -1 : 1));
  return (
    <View style={{ gap: spacing.md }}>
      {tiers.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }} accessibilityRole="tablist">
          {tiers.map(([t, name]) => (
            <Chip key={t} label={name} selected={t === tier} onPress={() => onTier(t)} />
          ))}
        </View>
      ) : null}
      <View style={{ gap: spacing.sm }} accessibilityRole="radiogroup">
        {shown.map((p) => (
          <SubscriptionPlanCard key={p.plan.code} item={p} selected={p.plan.code === selectedCode} onPress={() => onSelect(p)} />
        ))}
      </View>
    </View>
  );
}
