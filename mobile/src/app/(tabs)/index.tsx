import { router } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ProgressRing } from '@/components/charts/ProgressRing';
import { Card, CardSkeleton, EmptyState, ErrorState, OfflineBanner, ProgressBar, Text } from '@/components/ui';
import { GOALS, labelFor } from '@/constants/labels';
import { useProfile, useTargets } from '@/features/profile/hooks';
import { useSessionStore } from '@/stores/session-store';
import { useTheme } from '@/theme';
import { formatKcal, greetingFor } from '@/utils/format';

function MacroRow({ label, target, color }: { label: string; target: number; color: string }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="label">{label}</Text>
        <Text variant="caption" tone="secondary">
          0 / {Math.round(target)} g
        </Text>
      </View>
      <ProgressBar value={0} color={color} label={`${label}: 0 of ${Math.round(target)} grams`} />
    </View>
  );
}

export default function Home() {
  const { colors, spacing } = useTheme();
  const user = useSessionStore((s) => s.user);
  const profile = useProfile();
  const targets = useTargets();
  const refreshing = profile.isRefetching || targets.isRefetching;
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const t = targets.data;
  const hasTargets = t && t.method !== 'incomplete_profile';

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <OfflineBanner />
      <ScrollView
        contentContainerStyle={{ padding: spacing.xl, gap: spacing.lg }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void profile.refetch();
              void targets.refetch();
            }}
          />
        }>
        <View style={{ gap: spacing.xxs }}>
          <Text variant="caption" tone="secondary">
            {today}
          </Text>
          <Text variant="h1" accessibilityRole="header">
            {greetingFor()}, {user?.first_name}
          </Text>
          {profile.data?.goal ? (
            <Text tone="primary" variant="label">
              Goal: {labelFor(GOALS, profile.data.goal)}
            </Text>
          ) : null}
        </View>

        <Card style={{ gap: spacing.md }}>
          <Text variant="h2">Today’s nutrition</Text>
          {targets.isPending ? (
            <CardSkeleton />
          ) : targets.isError ? (
            <ErrorState error={targets.error} onRetry={() => void targets.refetch()} />
          ) : hasTargets && t ? (
            <View style={{ flexDirection: 'row', gap: spacing.lg, alignItems: 'center', flexWrap: 'wrap' }}>
              <ProgressRing value={0} center="0" caption={`of ${formatKcal(t.calories)}`} label={`0 of ${Math.round(t.calories)} calories eaten today`} />
              <View style={{ flex: 1, minWidth: 160, gap: spacing.sm }}>
                <MacroRow label="Protein" target={t.protein_g} color={colors.protein} />
                <MacroRow label="Carbs" target={t.carbs_g} color={colors.carbs} />
                <MacroRow label="Fat" target={t.fat_g} color={colors.fat} />
              </View>
            </View>
          ) : (
            <Text tone="secondary">Add your date of birth, height, weight and activity level in your profile to see daily targets.</Text>
          )}
          {t?.notes[0] && hasTargets ? (
            <Text variant="caption" tone="secondary">
              {t.notes[t.notes.length - 1]}
            </Text>
          ) : null}
        </Card>

        <Card>
          <EmptyState
            emoji="🍽️"
            title="No active meal plan yet"
            message="Your personalised plan and meal schedule will appear here once you’ve reviewed and confirmed it."
          />
        </Card>

        {t ? (
          <Card style={{ gap: spacing.sm }}>
            <Text variant="h2">Hydration</Text>
            <Text tone="secondary">Your daily guideline is about {(t.water_ml / 1000).toFixed(1)} litres. You can adjust it in your profile.</Text>
            <ProgressBar value={0} color={colors.water} label="Water today" />
          </Card>
        ) : null}

        <Card tone="primary" onPress={() => router.navigate('/assistant')} accessibilityLabel="Ask your nutrition assistant">
          <Text variant="h2" tone="inverse">
            Need help deciding what to eat?
          </Text>
          <Text tone="inverse">Ask your nutrition assistant →</Text>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
