import { View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Sticker } from '@/components/ui/Sticker';
import { Text } from '@/components/ui/Text';
import type { PlanFeature } from '@/types/api';
import { useTheme } from '@/theme';
import { featureLook } from '../utils/look';

/** Lists only the features the server says the plan grants (and that are enabled on this server). */
export function PremiumBenefits({ features, title }: { features: PlanFeature[]; title?: string }) {
  const { fields, radii, spacing } = useTheme();
  if (features.length === 0) return null;
  return (
    <Card style={{ gap: spacing.md }}>
      {title ? <Text variant="h2">{title}</Text> : null}
      {features.map((f) => (
        <View key={f.code} style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }} accessible accessibilityLabel={`${f.name}. ${benefitDetail(f)}`}>
          <View style={{ padding: spacing.xs, borderRadius: radii.lg, backgroundColor: fields[featureLook(f.code).field] }}>
            <Sticker name={featureLook(f.code).sticker} size={44} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{f.name}</Text>
            <Text variant="caption" tone="secondary">
              {benefitDetail(f)}
            </Text>
          </View>
        </View>
      ))}
    </Card>
  );
}

export function benefitDetail(f: PlanFeature): string {
  return (f.daily_limit ? `${f.description} Up to ${f.daily_limit} messages a day.` : f.description).trim();
}
