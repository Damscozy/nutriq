import { router } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ProgressRing } from '@/components/charts/ProgressRing';
import { Button, Card, CardSkeleton, EmptyState, ErrorState, OfflineBanner, ProgressBar, Text } from '@/components/ui';
import { GOALS, labelFor } from '@/constants/labels';
import { MealCard, Pill } from '@/features/plans/components';
import { WelcomeCard } from '@/features/home/WelcomeCard';
import { WaterCard } from '@/features/hydration/WaterCard';
import { useDashboard, useMealAction } from '@/features/plans/hooks';
import { consumedFrom, hhmm, nextMeal } from '@/features/plans/model';
import { useOutboxStore } from '@/services/outbox/outbox';
import { useSessionStore } from '@/stores/session-store';
import { useTheme } from '@/theme';
import { formatKcal, greetingFor, todayISO } from '@/utils/format';

function MacroRow({ label, value, target, color }: { label: string; value: number; target: number; color: string }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="label">{label}</Text>
        <Text variant="caption" tone="secondary">
          {Math.round(value)} / {Math.round(target)} g
        </Text>
      </View>
      <ProgressBar value={target > 0 ? value / target : 0} color={color} label={`${label}: ${Math.round(value)} of ${Math.round(target)} grams`} />
    </View>
  );
}

export default function Home() {
  const { colors, spacing } = useTheme();
  const user = useSessionStore((s) => s.user);
  const date = todayISO();
  const dash = useDashboard(date);
  const act = useMealAction();
  const pending = useOutboxStore((s) => s.items.length);
  const rejected = useOutboxStore((s) => s.rejected);
  const dismissRejected = useOutboxStore((s) => s.dismissRejected);
  const d = dash.data;
  const t = d?.targets;
  const hasTargets = !!t && t.method !== 'incomplete_profile';
  // Computed locally so offline (queued) completions show immediately.
  const consumed = d ? consumedFrom(d.meals) : null;
  const upcoming = d ? nextMeal(d.meals, true, hhmm()) : null;
  const completed = d?.meals.filter((m) => m.status === 'completed').length ?? 0;
  const longDate = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <OfflineBanner />
      <ScrollView
        contentContainerStyle={{ padding: spacing.xl, gap: spacing.lg }}
        refreshControl={<RefreshControl refreshing={dash.isRefetching} onRefresh={() => void dash.refetch()} />}>
        <View style={{ gap: spacing.xxs }}>
          <Text variant="caption" tone="secondary">
            {longDate}
          </Text>
          <Text variant="h1" accessibilityRole="header">
            {greetingFor()}, {d?.first_name ?? user?.first_name}
          </Text>
          {d?.goal ? (
            <Text tone="primary" variant="label">
              Goal: {labelFor(GOALS, d.goal)}
            </Text>
          ) : null}
        </View>

        <WelcomeCard firstName={user?.first_name} />

        <Card onPress={() => router.push('/foods')} accessibilityLabel="Explore foods: search the food catalogue and check nutrition">
          <Text variant="bodyStrong">Explore foods</Text>
          <Text variant="caption" tone="secondary">
            Search Nigerian and international foods, compare portions and see where the numbers come from.
          </Text>
        </Card>

        {pending > 0 ? <Pill label={`${pending} change${pending === 1 ? '' : 's'} waiting to sync`} tone="warning" /> : null}
        {rejected.length > 0 ? (
          <Card style={{ gap: spacing.sm }}>
            <Text tone="error">Some offline changes could not be saved: {rejected[0]?.message}</Text>
            <Button title="Dismiss" variant="ghost" size="sm" fullWidth={false} onPress={dismissRejected} />
          </Card>
        ) : null}

        {dash.isPending ? (
          <CardSkeleton />
        ) : dash.isError && !d ? (
          <Card>
            <ErrorState error={dash.error} onRetry={() => void dash.refetch()} />
          </Card>
        ) : d && t && consumed ? (
          <>
            {d.flagged_plan ? (
              <Card style={{ gap: spacing.sm, backgroundColor: colors.warningSurface }}>
                <Text variant="bodyStrong">Your plan is paused</Text>
                <Text>Your dietary restrictions changed, so “{d.flagged_plan.title}” needs to be checked again before you continue.</Text>
                <Button title="Review plan" size="sm" fullWidth={false} onPress={() => router.push(`/plan/${d.flagged_plan?.id}`)} />
              </Card>
            ) : null}

            <Card style={{ gap: spacing.md }}>
              <Text variant="h2">Today’s nutrition</Text>
              {hasTargets ? (
                <View style={{ flexDirection: 'row', gap: spacing.lg, alignItems: 'center', flexWrap: 'wrap' }}>
                  <ProgressRing
                    value={consumed.calories / t.calories}
                    center={String(Math.round(consumed.calories))}
                    caption={`of ${formatKcal(t.calories)}`}
                    label={`${Math.round(consumed.calories)} of ${Math.round(t.calories)} calories eaten today`}
                  />
                  <View style={{ flex: 1, minWidth: 160, gap: spacing.sm }}>
                    <MacroRow label="Protein" value={consumed.protein_g} target={t.protein_g} color={colors.protein} />
                    <MacroRow label="Carbs" value={consumed.carbs_g} target={t.carbs_g} color={colors.carbs} />
                    <MacroRow label="Fat" value={consumed.fat_g} target={t.fat_g} color={colors.fat} />
                  </View>
                </View>
              ) : (
                <Text tone="secondary">Add your date of birth, height, weight and activity level in your profile to see daily targets.</Text>
              )}
              {hasTargets && t.notes.length > 0 ? (
                <Text variant="caption" tone="secondary">
                  {t.notes[t.notes.length - 1]}
                </Text>
              ) : null}
            </Card>

            {d.active_plan ? (
              <>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text variant="h2">{upcoming ? 'Up next' : 'Today’s meals'}</Text>
                  <Text variant="caption" tone="secondary">
                    {completed} of {d.meals.length} eaten
                  </Text>
                </View>
                {upcoming ? (
                  <MealCard
                    meal={upcoming}
                    onPress={() => router.push(`/meal/${upcoming.id}`)}
                    onComplete={() => act(upcoming.id, 'complete')}
                    onSkip={() => act(upcoming.id, 'skip')}
                  />
                ) : null}
                {d.meals
                  .filter((m) => m.id !== upcoming?.id)
                  .map((m) => (
                    <MealCard key={m.id} meal={m} onPress={() => router.push(`/meal/${m.id}`)} onComplete={() => act(m.id, 'complete')} />
                  ))}
                {d.meals.length === 0 ? <Text tone="secondary">No meals are scheduled for today in your active plan.</Text> : null}
              </>
            ) : (
              <Card>
                <EmptyState
                  emoji="🍽️"
                  title="No active meal plan yet"
                  message="Create a plan, review each meal, and activate it to see your schedule here."
                  actionLabel="Create a meal plan"
                  onAction={() => router.push('/plan/generate')}
                />
              </Card>
            )}

            <WaterCard date={date} totalMl={d.hydration.total_ml} targetMl={d.hydration.target_ml} />

            {d.week.days.some((x) => x.planned > 0) ? (
              <Card style={{ gap: spacing.sm }}>
                <Text variant="h2">This week</Text>
                <Text tone="secondary">{Math.round(d.week.adherence_rate * 100)}% of planned meals eaten over the last 7 days</Text>
              </Card>
            ) : null}
          </>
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
