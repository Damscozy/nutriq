import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button, Card, CardSkeleton, ErrorState, Screen, Text } from '@/components/ui';
import { MealCard, Pill, SourceBadge, ValidationPanel } from '@/features/plans/components';
import {
  useActivatePlan,
  useDeletePlan,
  usePlan,
  useReplaceMeal,
  useRevalidatePlan,
  useReviewMeal,
  useValidatePlan,
} from '@/features/plans/hooks';
import { longDate, PLAN_STATUS_LABELS, planReadiness } from '@/features/plans/model';
import { errorMessage } from '@/services/api/errors';
import { useTheme } from '@/theme';
import type { Meal } from '@/types/api';

function ReviewActions({ planId, meal, replaceOnly = false }: { planId: string; meal: Meal; replaceOnly?: boolean }) {
  const { spacing } = useTheme();
  const review = useReviewMeal(planId);
  const replace = useReplaceMeal(planId);
  const busy = review.isPending || replace.isPending;
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        {!replaceOnly && meal.review_status !== 'accepted' ? (
          <Button title="Accept" size="sm" fullWidth={false} disabled={busy} onPress={() => review.mutate({ mealId: meal.id, decision: 'accept' })} />
        ) : null}
        {!replaceOnly && meal.review_status !== 'rejected' ? (
          <Button title="Reject" size="sm" variant="ghost" fullWidth={false} disabled={busy} onPress={() => review.mutate({ mealId: meal.id, decision: 'reject' })} />
        ) : null}
        <Button title="Replace" size="sm" variant="secondary" fullWidth={false} loading={replace.isPending} disabled={busy} onPress={() => replace.mutate({ mealId: meal.id })} />
      </View>
      {review.error || replace.error ? <FormError message={errorMessage(review.error ?? replace.error)} /> : null}
    </View>
  );
}

export default function PlanDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { spacing } = useTheme();
  const plan = usePlan(id);
  const validate = useValidatePlan(id);
  const activate = useActivatePlan(id);
  const revalidate = useRevalidatePlan(id);
  const remove = useDeletePlan();
  const [expanded, setExpanded] = useState<string | null>(null);
  const p = plan.data;

  if (plan.isPending) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: 'Meal plan' }} />
        <CardSkeleton />
      </Screen>
    );
  }
  if (!p) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: 'Meal plan' }} />
        <ErrorState error={plan.error} onRetry={() => void plan.refetch()} />
      </Screen>
    );
  }

  const r = planReadiness(p);
  const isDraft = p.status === 'draft';
  const confirmDelete = () =>
    Alert.alert('Delete this plan?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove.mutate(p.id, { onSuccess: () => router.back() }) },
    ]);

  const footer = isDraft ? (
    <View style={{ gap: spacing.sm }}>
      <Text variant="caption" tone="secondary" align="center">
        {r.accepted} of {r.total} meals accepted
        {r.rejected > 0 ? ` · replace ${r.rejected} rejected` : ''}
        {r.errors.length > 0 ? ` · ${r.errors.length} nutrition issue(s)` : ''}
      </Text>
      <Button title="Activate plan" disabled={!r.ready} loading={activate.isPending} onPress={() => activate.mutate(undefined, { onSuccess: () => router.replace('/plan') })} />
    </View>
  ) : p.status === 'needs_revalidation' ? (
    <Button title="Check against my new restrictions" loading={revalidate.isPending} onPress={() => revalidate.mutate()} />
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

      <ValidationPanel validation={p.validation} onValidate={p.status !== 'archived' ? () => validate.mutate() : undefined} validating={validate.isPending} />
      {activate.error ? <FormError message={errorMessage(activate.error)} /> : null}
      {revalidate.error ? <FormError message={errorMessage(revalidate.error)} /> : null}

      {p.days.map((d) => (
        <View key={d.date} style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', columnGap: spacing.sm }}>
            <Text variant="h2">{longDate(d.date)}</Text>
            <Text variant="caption" tone="secondary">
              {Math.round(d.totals.calories)} kcal
            </Text>
          </View>
          {d.meals.map((m) => {
            const flagged = p.validation?.issues.some((i) => i.meal_id === m.id && i.severity === 'error');
            const canReplace = m.status === 'planned' && (p.status === 'needs_revalidation' || p.status === 'active');
            return (
              <View key={m.id} style={{ gap: spacing.xs }}>
                <MealCard meal={m} mode={isDraft ? 'review' : 'track'} onPress={() => setExpanded(expanded === m.id ? null : m.id)} />
                {flagged ? <Text tone="error" variant="caption">This meal no longer fits your restrictions. Replace it.</Text> : null}
                {expanded === m.id ? (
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
                    <Button title="Open meal details" size="sm" variant="ghost" fullWidth={false} onPress={() => router.push(`/meal/${m.id}`)} />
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
        <Button title="Delete plan" variant="danger" loading={remove.isPending} onPress={confirmDelete} />
      ) : null}
    </Screen>
  );
}
