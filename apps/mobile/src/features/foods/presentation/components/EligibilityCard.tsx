import { View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import type { Eligibility } from '@/types/api';
import { EligibilityBadge } from './EligibilityBadge';

const HEADLINE: Record<Eligibility['status'], string> = {
  eligible: 'Suits your allergies and diet',
  excluded: 'Not suitable for you',
  requires_review: 'Check before eating',
  insufficient_data: "We can't confirm this is safe for you",
};

/** The backend's suitability result for the signed-in user, with every reason. */
export function EligibilityCard({ eligibility }: { eligibility: Eligibility }) {
  const { spacing } = useTheme();
  const reasons = eligibility.reasons.filter((r) => r.effect !== 'info' || eligibility.status === 'eligible');
  const alert = eligibility.status === 'excluded';
  return (
    <Card style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm }}>
        <Text variant="bodyStrong" tone={alert ? 'error' : undefined} accessibilityRole={alert ? 'alert' : undefined} style={{ flex: 1 }} testID="eligibility-headline">
          {HEADLINE[eligibility.status]}
        </Text>
        <EligibilityBadge eligibility={eligibility} />
      </View>
      {reasons.map((r) => (
        <Text key={r.code + r.message} variant="caption">
          • {r.message}
        </Text>
      ))}
      <Text variant="caption" tone="secondary">
        Based on the allergies and restrictions in your profile. Recipes and brands vary, so always check ingredients.
      </Text>
    </Card>
  );
}
