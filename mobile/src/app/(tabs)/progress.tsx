import { View } from 'react-native';

import { Card, CardSkeleton, ErrorState, Screen, Text } from '@/components/ui';
import { useProfile } from '@/features/profile/hooks';
import { useTheme } from '@/theme';
import { formatWeight } from '@/utils/units';

export default function Progress() {
  const { spacing } = useTheme();
  const profile = useProfile();
  const p = profile.data;
  return (
    <Screen edges={['top']}>
      <Text variant="h1" accessibilityRole="header">
        Progress
      </Text>
      {profile.isPending ? (
        <CardSkeleton />
      ) : profile.isError ? (
        <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />
      ) : p ? (
        <Card style={{ flexDirection: 'row', gap: spacing.lg }}>
          <View style={{ flex: 1 }}>
            <Text variant="caption" tone="secondary">
              Current weight
            </Text>
            <Text variant="stat">{formatWeight(p.weight_kg, p.unit_system)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="caption" tone="secondary">
              Target weight
            </Text>
            <Text variant="stat">{formatWeight(p.target_weight_kg, p.unit_system)}</Text>
          </View>
        </Card>
      ) : null}
      <Text tone="secondary">Weight history, meal adherence and hydration trends will appear here as you log them.</Text>
    </Screen>
  );
}
