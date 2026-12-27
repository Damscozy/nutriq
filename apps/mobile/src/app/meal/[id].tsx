import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button, Card, CardSkeleton, ErrorState, Screen, Text } from '@/components/ui';
import { MacroSplit, MealPhoto, Pill, StatTiles, VerificationNote } from '@/features/plans/components';
import { useMeal, useMealAction, usePatchMeal, useSubstitute, useSubstitutes } from '@/features/plans/hooks';
import { longDate, slotLabel } from '@/features/plans/model';
import { errorMessage } from '@/services/api/errors';
import { useIsOnline } from '@/stores/network-store';
import { useTheme } from '@/theme';
import type { Macros } from '@/types/api';
import { clock12, formatKcal, formatMoney } from '@/utils/format';

function signed(n: number, unit: string): string {
  const r = Math.round(n);
  return `${r > 0 ? '+' : ''}${r}${unit}`;
}

function MacroGrid({ m }: { m: Macros }) {
  const { spacing } = useTheme();
  const cells = [
    { label: 'Calories', value: formatKcal(m.calories) },
    { label: 'Protein', value: `${Math.round(m.protein_g)} g` },
    { label: 'Carbs', value: `${Math.round(m.carbs_g)} g` },
    { label: 'Fat', value: `${Math.round(m.fat_g)} g` },
  ];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
      {cells.map((c) => (
        <View key={c.label} style={{ minWidth: 70 }}>
          <Text variant="caption" tone="secondary">
            {c.label}
          </Text>
          <Text variant="bodyStrong">{c.value}</Text>
        </View>
      ))}
    </View>
  );
}

function SubstitutePicker({ mealId, itemId, onDone }: { mealId: string; itemId: string; onDone: () => void }) {
  const { spacing } = useTheme();
  const subs = useSubstitutes(mealId, itemId);
  const substitute = useSubstitute(mealId);
  if (subs.isPending) return <ActivityIndicator accessibilityLabel="Loading substitutes" />;
  if (subs.isError) return <ErrorState error={subs.error} onRetry={() => void subs.refetch()} />;
  if (subs.data.length === 0) return <Text tone="secondary">No suitable substitutes fit your restrictions for this item.</Text>;
  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="caption" tone="secondary">
        Portions are sized to match the original item’s {subs.data[0]?.match_basis === 'protein' ? 'protein' : 'calories'}.
      </Text>
      {subs.data.map((s) => (
        <Card
          key={s.food.id}
          onPress={() => substitute.mutate({ itemId, foodId: s.food.id }, { onSuccess: onDone })}
          accessibilityLabel={`Swap for ${Math.round(s.grams)} grams of ${s.food.name}, ${Math.round(s.macros.calories)} calories`}
          style={{ gap: spacing.xs }}>
          <Text variant="bodyStrong">
            {s.food.name} · {Math.round(s.grams)} g
          </Text>
          <Text variant="caption" tone="secondary">
            {formatKcal(s.macros.calories)} ({signed(s.delta.calories, ' kcal')}) · P {Math.round(s.macros.protein_g)} g ({signed(s.delta.protein_g, ' g')})
            {s.price_estimate !== null ? ` · ≈ ${formatMoney(s.price_estimate, s.food.price_estimate?.currency ?? 'NGN')}` : ''}
          </Text>
          <VerificationNote status={s.food.source.verification_status} />
        </Card>
      ))}
      {substitute.error ? <FormError message={errorMessage(substitute.error)} /> : null}
    </View>
  );
}

export default function MealDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, fields, spacing, radii } = useTheme();
  const meal = useMeal(id);
  const act = useMealAction();
  const patch = usePatchMeal();
  const online = useIsOnline();
  const [swapping, setSwapping] = useState<string | null>(null);
  const m = meal.data;

  if (!m) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: 'Meal' }} />
        {meal.isPending ? <CardSkeleton /> : <ErrorState error={meal.error} onRetry={() => void meal.refetch()} />}
      </Screen>
    );
  }
  const unverified = m.items.some((i) => i.verification_status !== 'verified');

  return (
    <Screen
      footer={
        m.status === 'planned' ? (
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button title="✓ Mark as eaten" accessibilityLabel="Mark as eaten" style={{ flex: 1, borderRadius: radii.pill, paddingHorizontal: spacing.md }} onPress={() => act(m.id, 'complete')} />
            <Button title="Skip" variant="ghost" fullWidth={false} style={{ borderRadius: radii.pill }} onPress={() => act(m.id, 'skip')} />
          </View>
        ) : (
          <Button title="Undo" variant="secondary" style={{ borderRadius: radii.pill }} onPress={() => act(m.id, 'reset')} />
        )
      }>
      <Stack.Screen options={{ headerShown: true, title: slotLabel(m) }} />
      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <MealPhoto meal={m} size={200} />
        <Text variant="caption" tone="secondary">
          {longDate(m.date)} · {clock12(m.scheduled_time)}
        </Text>
        <Text variant="h1" align="center" accessibilityRole="header">
          {m.name}
        </Text>
        {m.description ? (
          <Text tone="secondary" align="center">
            {m.description}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', justifyContent: 'center' }}>
          <Pill label={m.status === 'completed' ? 'Eaten' : m.status === 'skipped' ? 'Skipped' : 'Planned'} tone={m.status === 'completed' ? 'success' : 'neutral'} />
          {m.estimated_cost !== null ? <Pill label={`≈ ${formatMoney(m.estimated_cost, m.currency)}`} /> : null}
        </View>
      </View>

      <StatTiles
        tiles={[
          { icon: 'clock', label: m.prep_minutes ? `${m.prep_minutes} min` : 'No prep time', color: fields.lilac },
          { icon: 'plate', label: `${m.items.length} ${m.items.length === 1 ? 'food' : 'foods'}`, color: fields.sky },
          { icon: 'flame', label: formatKcal(m.totals.calories), color: fields.peach },
        ]}
      />

      <Card style={{ gap: spacing.md, borderRadius: radii.xl }}>
        <Text variant="h2">Per serving</Text>
        <MacroSplit m={m.totals} />
        <MacroGrid m={m.totals} />
        {unverified ? (
          <Text variant="caption" tone="secondary">
            Some values are estimates from published food tables and have not been lab-verified yet.
          </Text>
        ) : null}
      </Card>

      {m.recommendation_reason ? (
        <Card style={{ gap: spacing.xs }}>
          <Text variant="bodyStrong">Why this meal</Text>
          <Text tone="secondary">{m.recommendation_reason}</Text>
        </Card>
      ) : null}

      <Text variant="h2">What’s in it</Text>
      {m.items.map((it) => (
        <Card key={it.id} style={{ gap: spacing.xs, borderRadius: radii.xl }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
            <Text variant="bodyStrong" style={{ flex: 1 }}>
              {it.food_name}
            </Text>
            <Text variant="label">{Math.round(it.grams)} g</Text>
          </View>
          {it.household_measure ? (
            <Text variant="caption" tone="secondary">
              {it.household_measure}
            </Text>
          ) : null}
          <Text variant="caption" tone="secondary">
            {formatKcal(it.macros.calories)} · P {Math.round(it.macros.protein_g)} g · C {Math.round(it.macros.carbs_g)} g · F {Math.round(it.macros.fat_g)} g
          </Text>
          <VerificationNote status={it.verification_status} />
          {m.status === 'planned' ? (
            <Button
              title={swapping === it.id ? 'Cancel swap' : 'Swap this food'}
              size="sm"
              variant="ghost"
              fullWidth={false}
              disabled={!online}
              onPress={() => setSwapping(swapping === it.id ? null : it.id)}
            />
          ) : null}
          {swapping === it.id ? <SubstitutePicker mealId={m.id} itemId={it.id} onDone={() => setSwapping(null)} /> : null}
        </Card>
      ))}

      <Button
        title={m.is_favourite ? '★ Remove from favourites' : '☆ Add to favourites'}
        variant="secondary"
        loading={patch.isPending}
        disabled={!online}
        onPress={() => patch.mutate({ mealId: m.id, patch: { is_favourite: !m.is_favourite } })}
      />
      {patch.error ? <FormError message={errorMessage(patch.error)} /> : null}
      <Text variant="caption" tone="secondary" style={{ color: colors.textSecondary }}>
        Nutrition values are estimates for general guidance, not medical advice.
      </Text>
    </Screen>
  );
}
