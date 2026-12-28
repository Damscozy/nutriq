import { Stack } from 'expo-router';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button, Card, CardSkeleton, ErrorState, Pill, Screen, Text } from '@/components/ui';
import { useTheme } from '@/theme';
import type { Meal } from '@/types/api';
import { longDate } from '@/utils/dates';

import { PLAN_STATUS_LABELS } from '../../domain/models/plan';
import { MealCard, SourceBadge, ValidationPanel } from '../components';
import { useMealReviewViewModel, usePlanDetailViewModel } from '../viewmodels/usePlanDetailViewModel';

function ReviewActions({ planId, meal, replaceOnly = false }: { planId: string; meal: Meal; replaceOnly?: boolean }) {
  const { spacing } = useTheme();
  const { state, actions } = useMealReviewViewModel(planId, meal, replaceOnly);
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        {state.canAccept ? (
          <Button title="Accept" size="sm" fullWidth={false} disabled={state.busy} onPress={actions.accept} />
        ) : null}
        {state.canReject ? (
          <Button title="Reject" size="sm" variant="ghost" fullWidth={false} disabled={state.busy} onPress={actions.reject} />
        ) : null}
        <Button title="Replace" size="sm" variant="secondary" fullWidth={false} loading={state.replacing} disabled={state.busy} onPress={actions.replace} />
      </View>
      <FormError message={state.error} />
    </View>
  );
}

export function PlanDetailScreen() {
  const { spacing } = useTheme();
  const { state, actions } = usePlanDetailViewModel();
  const { plan: p, readiness: r, isDraft } = state;

  if (!p || !r) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: 'Meal plan' }} />
        {state.loading ? <CardSkeleton /> : <ErrorState error={state.error} onRetry={actions.retry} />}
      </Screen>
    );
  }

  const footer = isDraft ? (
    <View style={{ gap: spacing.sm }}>
      <Text variant="caption" tone="secondary" align="center">
        {r.accepted} of {r.total} meals accepted
        {r.rejected > 0 ? ` · replace ${r.rejected} rejected` : ''}
        {r.errors.length > 0 ? ` · ${r.errors.length} nutrition issue(s)` : ''}
      </Text>
      <Button title="Activate plan" disabled={!r.ready} loading={state.activating} onPress={actions.activate} />
    </View>
  ) : p.status === 'needs_revalidation' ? (
    <Button title="Check against my new restrictions" loading={state.revalidating} onPress={actions.revalidate} />
  ) : undefined;

  return (
    <Screen footer={footer}>
      <Stack.Screen options={{ headerShown: true, title: isDraft ? 'Review plan' : 'Meal plan' }} />
      <View style={{ gap: spacing.xs }}>
        <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
          <Pill label={PLAN_STATUS_LABELS[p.status]} tone={p.status === 'active' ? 'success' : p.status === 'needs_revalidation' ? 'warning' : 'neutral'} />
          <SourceBadge source={p.source} />
        </View>
        <Text variant="h1" accessibilityRole="header">
          {p.title}
        </Text>
        <Text tone="secondary">
          Daily target {Math.round(p.targets.calories)} kcal · {Math.round(p.targets.protein_g)} g protein · {Math.round(p.targets.carbs_g)} g carbs ·{' '}
          {Math.round(p.targets.fat_g)} g fat
        </Text>
        {isDraft ? <Text tone="secondary">Accept each meal, or replace any you don’t like. You can also open a meal to swap individual foods.</Text> : null}
        {p.status === 'needs_revalidation' ? (
          <Text>Your dietary restrictions changed after this plan was created. Check it again; any meal that no longer fits can be replaced.</Text>
        ) : null}
      </View>

      <ValidationPanel validation={p.validation} onValidate={p.status !== 'archived' ? actions.validate : undefined} validating={state.validating} />
      <FormError message={state.activateError} />
      <FormError message={state.revalidateError} />

      {p.days.map((d) => (
        <View key={d.date} style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', columnGap: spacing.sm }}>
            <Text variant="h2">{longDate(d.date)}</Text>
            <Text variant="caption" tone="secondary">
              {Math.round(d.totals.calories)} kcal
            </Text>
          </View>
          {d.meals.map((m) => {
            const flagged = state.flagged.has(m.id);
            const canReplace = state.replaceable && m.status === 'planned';
            const expanded = state.expanded === m.id;
            return (
              <View key={m.id} style={{ gap: spacing.xs }}>
                <MealCard meal={m} mode={isDraft ? 'review' : 'track'} onPress={() => actions.toggle(m.id)} />
                {flagged ? <Text tone="error" variant="caption">This meal no longer fits your restrictions. Replace it.</Text> : null}
                {expanded ? (
                  <Card style={{ gap: spacing.sm }}>
                    {m.recommendation_reason ? (
                      <Text variant="caption" tone="secondary">
                        Why: {m.recommendation_reason}
                      </Text>
                    ) : null}
                    {m.items.map((it) => (
                      <Text key={it.id} variant="caption">
                        • {it.food_name} — {Math.round(it.grams)} g{it.household_measure ? ` (${it.household_measure})` : ''}
                      </Text>
                    ))}
                    {isDraft ? <ReviewActions planId={p.id} meal={m} /> : canReplace ? <ReviewActions planId={p.id} meal={m} replaceOnly /> : null}
                    <Button title="Open meal details" size="sm" variant="ghost" fullWidth={false} onPress={() => actions.openMeal(m.id)} />
                  </Card>
                ) : isDraft && m.review_status !== 'accepted' ? (
                  <ReviewActions planId={p.id} meal={m} />
                ) : null}
              </View>
            );
          })}
        </View>
      ))}

      {isDraft || p.status === 'archived' ? (
        <Button title="Delete plan" variant="danger" loading={state.deleting} onPress={actions.confirmDelete} />
      ) : null}
    </Screen>
  );
}
