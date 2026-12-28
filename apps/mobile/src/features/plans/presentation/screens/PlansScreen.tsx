import { View } from 'react-native';

import { Button, Card, CardSkeleton, EmptyState, ErrorState, Pill, Screen, Text } from '@/components/ui';
import { useTheme } from '@/theme';

import { PLAN_STATUS_LABELS } from '../../domain/models/plan';
import { DayStrip, MealCard, SourceBadge } from '../components';
import { usePlansViewModel } from '../viewmodels/usePlansViewModel';

export function PlansScreen() {
  const { fields, spacing } = useTheme();
  const { state, actions } = usePlansViewModel();
  const { plan, day } = state;

  return (
    <Screen edges={['top']}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: spacing.xs }}>
        <Text variant="h1" accessibilityRole="header">
          My meals
        </Text>
        <Button title="New plan" size="sm" fullWidth={false} variant="secondary" onPress={actions.createPlan} />
      </View>

      {state.toReview.map((p) => (
        <Card key={p.id} onPress={() => actions.openPlan(p.id)} accessibilityLabel={`${p.title}, ${PLAN_STATUS_LABELS[p.status]}`} style={{ gap: spacing.xs }}>
          <Pill label={PLAN_STATUS_LABELS[p.status]} tone={p.status === 'draft' ? 'info' : 'warning'} />
          <Text variant="bodyStrong">{p.title}</Text>
          <Text variant="caption" tone="primary">
            Open to review →
          </Text>
        </Card>
      ))}

      {state.loading ? (
        <CardSkeleton />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={actions.retry} />
      ) : !plan ? (
        <Card>
          <EmptyState
            sticker="calendar"
            title="No active plan"
            message="Generate a daily, weekly or monthly plan from foods that fit your diet, allergies and budget. You review every meal before it goes live."
            actionLabel="Create a meal plan"
            onAction={actions.createPlan}
          />
        </Card>
      ) : (
        <>
          <Card onPress={() => actions.openPlan(plan.id)} accessibilityLabel={`Plan details: ${plan.title}`} style={{ gap: spacing.xs, backgroundColor: fields.leaf }}>
            <SourceBadge source={plan.source} />
            <Text variant="bodyStrong">{plan.title}</Text>
            <Text variant="caption" tone="secondary">
              Daily target {Math.round(plan.targets.calories)} kcal · {Math.round(plan.targets.protein_g)} g protein
            </Text>
          </Card>
          <Text variant="h2">
            <Text variant="h2" tone="primary">
              {`${state.dayName}, `}
            </Text>
            {state.dateLabel}
          </Text>
          <DayStrip days={state.days} selected={state.selected} onSelect={actions.selectDay} doneDates={state.doneDates} />
          {day ? (
            <>
              <Text variant="caption" tone="secondary">
                {Math.round(day.totals.calories)} kcal planned · P {Math.round(day.totals.protein_g)} g · C {Math.round(day.totals.carbs_g)} g · F{' '}
                {Math.round(day.totals.fat_g)} g
              </Text>
              {day.meals.map((m) => (
                <MealCard
                  key={m.id}
                  meal={m}
                  onPress={() => actions.openMeal(m.id)}
                  onComplete={state.canLog ? () => actions.complete(m.id) : undefined}
                  onSkip={state.canLog ? () => actions.skip(m.id) : undefined}
                />
              ))}
            </>
          ) : (
            <Text tone="secondary">This plan has no meals on the selected day.</Text>
          )}
        </>
      )}
    </Screen>
  );
}
