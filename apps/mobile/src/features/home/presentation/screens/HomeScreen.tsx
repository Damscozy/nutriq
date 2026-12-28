import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Mascot } from '@/components/ui/Mascot';
import { Appear, RollingNumber } from '@/components/ui/motion';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/States';
import { Sticker } from '@/components/ui/Sticker';
import { Text } from '@/components/ui/Text';
import { MealCard, MealRow, Pill, StatTiles } from '@/features/plans/presentation/components';
import { SeasonCard } from '@/features/seasons/presentation/components/SeasonCard';
import { WelcomeCard } from '../components/WelcomeCard';
import { WaterCard } from '@/features/hydration/presentation/components/WaterCard';
import { useDashboard, useMealAction } from '@/features/plans/presentation/queries';
import { consumedFrom, nextMeal } from '@/features/plans/domain/models/plan';
import { useOutboxStore } from '@/services/outbox/outbox';
import { useSessionStore } from '@/stores/session-store';
import { useTheme } from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { contentFrame } from '@/utils/responsive';
import { formatKcal, greetingFor, hhmm, todayISO } from '@/utils/format';

function MacroRow({ label, value, target, color }: { label: string; value: number; target: number; color: string }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <Text variant="label">{label}</Text>
        <Text variant="caption" tone="secondary">
          {Math.round(value)} / {Math.round(target)} g
        </Text>
      </View>
      <ProgressBar value={target > 0 ? value / target : 0} color={color} label={`${label}: ${Math.round(value)} of ${Math.round(target)} grams`} />
    </View>
  );
}

/** The number people open the app for, with Rodo beside it. Wording stays neutral above and below the target. */
function CaloriesHero({ eaten, target }: { eaten: number; target: number }) {
  const { spacing } = useTheme();
  const { tight } = useResponsive();
  const left = Math.round(target - eaten);
  const share = target > 0 ? eaten / target : 0;
  const near = Math.abs(left) < 50;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <View
        style={{ flex: 1, gap: spacing.xs }}
        accessible
        accessibilityLabel={`${near ? 'Right around your target' : left > 0 ? `${left} calories left` : `${-left} calories over your guide`}. ${Math.round(eaten)} of ${Math.round(target)} eaten today`}>
        <Text variant="bodyStrong">{near ? 'Today' : left > 0 ? 'Calories left' : 'Over your guide by'}</Text>
        {near ? (
          <Text variant="hero" numberOfLines={1} adjustsFontSizeToFit>
            On target
          </Text>
        ) : (
          <RollingNumber value={Math.abs(left)} variant={tight ? 'display' : 'hero'} maxFontSizeMultiplier={1} />
        )}
        <Pill label={`${Math.round(eaten).toLocaleString()} of ${formatKcal(target)} eaten`} />
      </View>
      <Mascot size={128} mood={share === 0 ? 'calm' : 'happy'} reactTo={Math.round(eaten)} />
    </View>
  );
}

export function HomeScreen() {
  const { colors, fields, spacing } = useTheme();
  const user = useSessionStore((s) => s.user);
  const date = todayISO();
  const dash = useDashboard(date);
  const act = useMealAction();
  const pending = useOutboxStore((s) => s.items.length);
  // Most changes sync at once. Only mention the ones that do not, or the page would jump on every tap.
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setStuck(pending > 0), pending > 0 ? 2000 : 0);
    return () => clearTimeout(timer);
  }, [pending]);
  const rejected = useOutboxStore((s) => s.rejected);
  const dismissRejected = useOutboxStore((s) => s.dismissRejected);
  const d = dash.data;
  const t = d?.targets;
  const hasTargets = !!t && t.method !== 'incomplete_profile';
  // Computed locally so offline (queued) completions show immediately.
  const consumed = d ? consumedFrom(d.meals) : null;
  const upcoming = d ? nextMeal(d.meals, true, hhmm()) : null;
  const others = d?.meals.filter((m) => m.id !== upcoming?.id) ?? [];
  const completed = d?.meals.filter((m) => m.status === 'completed').length ?? 0;
  const longDate = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <OfflineBanner />
      <ScrollView
        refreshControl={<RefreshControl refreshing={dash.isRefetching} onRefresh={() => void dash.refetch()} />}>
        <View style={[contentFrame, { padding: spacing.xl, gap: spacing.lg }]}>
        <View style={{ gap: spacing.xxs }}>
          <Text variant="caption" tone="secondary">
            {longDate}
          </Text>
          <Text variant="h2" accessibilityRole="header">
            {greetingFor()}, {d?.first_name ?? user?.first_name}
          </Text>
        </View>

        <WelcomeCard firstName={user?.first_name} />
        <SeasonCard />

        {stuck && pending > 0 ? <Pill label={`${pending} change${pending === 1 ? '' : 's'} waiting to sync`} tone="warning" /> : null}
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

            {hasTargets ? (
              <Appear style={{ gap: spacing.lg }}>
                <CaloriesHero eaten={consumed.calories} target={t.calories} />
                <Card style={{ gap: spacing.md }}>
                  <MacroRow label="Protein" value={consumed.protein_g} target={t.protein_g} color={colors.protein} />
                  <MacroRow label="Carbs" value={consumed.carbs_g} target={t.carbs_g} color={colors.carbs} />
                  <MacroRow label="Fat" value={consumed.fat_g} target={t.fat_g} color={colors.fat} />
                </Card>
              </Appear>
            ) : (
              <Card style={{ gap: spacing.sm }}>
                <Text variant="h2">Today’s nutrition</Text>
                <Text tone="secondary">Add your date of birth, height, weight and activity level in your profile to see daily targets.</Text>
              </Card>
            )}

            <Appear order={1} style={{ gap: spacing.lg }}>
            {d.active_plan ? (
              <>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: spacing.xs }}>
                  <Text variant="h2">{upcoming ? 'Up next' : 'Today’s meals'}</Text>
                  <Text variant="caption" tone="secondary">
                    {completed} of {d.meals.length} eaten
                  </Text>
                </View>
                {upcoming ? (
                  <MealCard
                    highlight
                    meal={upcoming}
                    onPress={() => router.push(`/meal/${upcoming.id}`)}
                    onComplete={() => act(upcoming.id, 'complete')}
                    onSkip={() => act(upcoming.id, 'skip')}
                  />
                ) : null}
                {others.length > 0 ? (
                  <Card style={{ gap: spacing.md }}>
                    {others.map((m) => (
                      <MealRow key={m.id} meal={m} onPress={() => router.push(`/meal/${m.id}`)} onComplete={() => act(m.id, 'complete')} />
                    ))}
                  </Card>
                ) : null}
                {d.meals.length === 0 ? <Text tone="secondary">No meals are scheduled for today in your active plan.</Text> : null}
              </>
            ) : (
              <Card>
                <EmptyState
                  sticker="calendar"
                  title="No active meal plan yet"
                  message="Create a plan, review each meal, and activate it to see your schedule here."
                  actionLabel="Create a meal plan"
                  onAction={() => router.push('/plan/generate')}
                />
              </Card>
            )}
            </Appear>

            <Appear order={2} style={{ gap: spacing.lg }}>
            <StatTiles
              tiles={[
                { icon: 'search', label: 'Foods', color: fields.leaf, onPress: () => router.push('/foods'), hint: 'Search the food catalogue and check nutrition' },
                { icon: 'water', label: 'Water', color: fields.sky, onPress: () => router.push('/hydration'), hint: 'Log water and see today’s total' },
                { icon: 'heart', label: 'For you', color: fields.peach, onPress: () => router.push('/recommendations'), hint: 'Food suggestions that fit your profile' },
              ]}
            />

            <WaterCard date={date} totalMl={d.hydration.total_ml} targetMl={d.hydration.target_ml} />
            </Appear>

            {d.week.days.some((x) => x.planned > 0) ? (
              <Card style={{ gap: spacing.sm }}>
                <Text variant="h2">This week</Text>
                <Text tone="secondary">{Math.round(d.week.adherence_rate * 100)}% of planned meals eaten over the last 7 days</Text>
              </Card>
            ) : null}

            {hasTargets && t.notes.length > 0 ? (
              <Text variant="caption" tone="secondary">
                {t.notes[t.notes.length - 1]}
              </Text>
            ) : null}
          </>
        ) : null}

        <Card onPress={() => router.navigate('/assistant')} accessibilityLabel="Ask your nutrition assistant" style={{ backgroundColor: fields.lilac }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <View style={{ flex: 1, gap: spacing.xs }}>
              <Text variant="h2">
                Need help deciding what to eat?
              </Text>
              <Text>Ask your nutrition assistant →</Text>
            </View>
            <Sticker name="chat" size={68} tilt={6} />
          </View>
        </Card>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
