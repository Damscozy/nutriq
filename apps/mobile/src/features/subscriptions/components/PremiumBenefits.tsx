import { View } from 'react-native';

import { Text } from '@/components/ui/Text';
import type { PlanFeature } from '@/types/api';
import { useTheme } from '@/theme';

/** Lists only the features the server says the plan grants (and that are enabled on this server). */
export function PremiumBenefits({ features, title }: { features: PlanFeature[]; title?: string }) {
  const { colors, spacing, radii } = useTheme();
  if (features.length === 0) return null;
  return (
    <View style={{ gap: spacing.sm }} accessibilityRole="list">
      {title ? <Text variant="h2">{title}</Text> : null}
      {features.map((f) => (
        <View key={f.code} style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' }} accessible accessibilityLabel={`${f.name}. ${benefitDetail(f)}`}>
          <View style={{ width: 24, height: 24, borderRadius: radii.pill, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
            <Text variant="label" style={{ color: colors.primary }}>
              ✓
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{f.name}</Text>
            <Text variant="caption" tone="secondary">
              {benefitDetail(f)}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

export function benefitDetail(f: PlanFeature): string {
  return (f.daily_limit ? `${f.description} Up to ${f.daily_limit} messages a day.` : f.description).trim();
}
