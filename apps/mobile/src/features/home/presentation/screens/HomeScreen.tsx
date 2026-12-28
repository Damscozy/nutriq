import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, CardSkeleton, EmptyState, ErrorState, OfflineBanner, Pill, ProgressBar, StatTiles, Text } from '@/components/ui';
import { Mascot } from '@/components/ui/Mascot';
import { Appear, RollingNumber } from '@/components/ui/motion';
import { Sticker } from '@/components/ui/Sticker';
import { WaterCard } from '@/features/hydration/presentation/components/WaterCard';
import { NewsCard } from '@/features/messages/presentation/components/NewsCard';
import { MealCard, MealRow } from '@/features/plans/presentation/components';
import { SeasonCard } from '@/features/seasons/presentation/components/SeasonCard';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/theme';
import { formatKcal } from '@/utils/format';
import { contentFrame } from '@/utils/responsive';

import { WelcomeCard } from '../components/WelcomeCard';
import { useHomeViewModel } from '../viewmodels/useHomeViewModel';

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
  const { state, actions } = useHomeViewModel();
  const { dashboard: d, targets: t, consumed, upcoming, otherMeals } = state;
  const flagged = d?.flagged_plan;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <OfflineBanner />
      <ScrollView
        refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={actions.refresh} />}>
        <View style={[contentFrame, { padding: spacing.xl, gap: spacing.lg }]}>
        <View style={{ gap: spacing.xxs }}>
          <Text variant="caption" tone="secondary">
            {state.dateLabel}
          </Text>
          <Text variant="h2" accessibilityRole="header">
            {state.greeting}
          </Text>
        </View>

        <WelcomeCard firstName={state.firstName} />
        <SeasonCard />

        {state.stuckChanges > 0 ? <Pill label={`${state.stuckChanges} change${state.stuckChanges === 1 ? '' : 's'} waiting to sync`} tone="warning" /> : null}
        {state.hasRejected ? (
          <Card style={{ gap: spacing.sm }}>
            <Text tone="error">Some offline changes could not be saved: {state.rejectedMessage}</Text>
            <Button title="Dismiss" variant="ghost" size="sm" fullWidth={false} onPress={actions.dismissRejected} />
          </Card>
        ) : null}

        {state.loading ? (
          <CardSkeleton />
        ) : state.error ? (
          <Card>
            <ErrorState error={state.error} onRetry={actions.refresh} />
          </Card>
        ) : d ? (
          <>
            {flagged ? (
              <Card style={{ gap: spacing.sm, backgroundColor: colors.warningSurface }}>
                <Text variant="bodyStrong">Your plan is paused</Text>
                <Text>Your dietary restrictions changed, so “{flagged.title}” needs to be checked again before you continue.</Text>
                <Button title="Review plan" size="sm" fullWidth={false} onPress={() => actions.openPlan(flagged.id)} />
              </Card>
            ) : null}

            {t ? (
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
                    {state.eatenCount} of {d.meals.length} eaten
                  </Text>
                </View>
                {upcoming ? (
                  <MealCard
                    highlight
                    meal={upcoming}
                    onPress={() => actions.openMeal(upcoming.id)}
                    onComplete={() => actions.complete(upcoming.id)}
                    onSkip={() => actions.skip(upcoming.id)}
                  />
                ) : null}
                {otherMeals.length > 0 ? (
                  <Card style={{ gap: spacing.md }}>
                    {otherMeals.map((m) => (
                      <MealRow key={m.id} meal={m} onPress={() => actions.openMeal(m.id)} onComplete={() => actions.complete(m.id)} />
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
                  onAction={actions.createPlan}
                />
              </Card>
            )}
            </Appear>

            <Appear order={2} style={{ gap: spacing.lg }}>
            <StatTiles
              tiles={[
                { icon: 'search', label: 'Foods', color: fields.leaf, onPress: actions.openFoods, hint: 'Search the food catalogue and check nutrition' },
                { icon: 'water', label: 'Water', color: fields.sky, onPress: actions.openWater, hint: 'Log water and see today’s total' },
                ...(state.showSuggestions
                  ? [{ icon: 'heart' as const, label: 'For you', color: fields.peach, onPress: actions.openRecommendations, hint: 'Food suggestions that fit your profile' }]
                  : []),
              ]}
            />

            <WaterCard date={state.date} totalMl={d.hydration.total_ml} targetMl={d.hydration.target_ml} />
            </Appear>

            {state.weekEaten !== null ? (
              <Card style={{ gap: spacing.sm }}>
                <Text variant="h2">This week</Text>
                <Text tone="secondary">{state.weekEaten}% of planned meals eaten over the last 7 days</Text>
              </Card>
            ) : null}

            {state.note ? (
              <Text variant="caption" tone="secondary">
                {state.note}
              </Text>
            ) : null}
          </>
        ) : null}

        <NewsCard />

        {state.showAssistant ? (
          <Card onPress={actions.openAssistant} accessibilityLabel="Ask your nutrition assistant" style={{ backgroundColor: fields.lilac }}>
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
        ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
