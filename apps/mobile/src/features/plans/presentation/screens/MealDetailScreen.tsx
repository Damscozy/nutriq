import { Stack } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { BottomSheet, Button, Card, CardSkeleton, ErrorState, Pill, Screen, StatTiles, Text, Wrap } from '@/components/ui';
import { Title } from '@/components/ui/motion';
import { Sticker } from '@/components/ui/Sticker';
import { useTheme } from '@/theme';
import type { Macros } from '@/types/api';
import { longDate } from '@/utils/dates';
import { clock12, formatKcal, formatMoney } from '@/utils/format';

import { slotLabel } from '../../domain/models/plan';
import { MacroSplit, MealPhoto, VerificationNote } from '../components';
import { MEAL_STATUS } from '../components/mealStatus';
import { useMealDetailViewModel, useSubstituteViewModel } from '../viewmodels/useMealDetailViewModel';

function signed(n: number, unit: string): string {
  const r = Math.round(n);
  return `${r > 0 ? '+' : ''}${r}${unit}`;
}

function MacroGrid({ m }: { m: Macros }) {
  const cells = [
    { label: 'Calories', value: formatKcal(m.calories) },
    { label: 'Protein', value: `${Math.round(m.protein_g)} g` },
    { label: 'Carbs', value: `${Math.round(m.carbs_g)} g` },
    { label: 'Fat', value: `${Math.round(m.fat_g)} g` },
  ];
  return (
    <Wrap gap="md">
      {cells.map((c) => (
        <View key={c.label} style={{ minWidth: 70 }}>
          <Text variant="caption" tone="secondary">
            {c.label}
          </Text>
          <Text variant="bodyStrong">{c.value}</Text>
        </View>
      ))}
    </Wrap>
  );
}

function SubstitutePicker({ mealId, itemId, onDone }: { mealId: string; itemId: string; onDone: () => void }) {
  const { spacing } = useTheme();
  const { state, actions } = useSubstituteViewModel(mealId, itemId, onDone);
  if (state.loading) return <ActivityIndicator accessibilityLabel="Loading substitutes" />;
  if (state.loadError) return <ErrorState error={state.loadError} onRetry={actions.retry} />;
  if (state.choices.length === 0) return <Text tone="secondary">No suitable substitutes fit your restrictions for this item.</Text>;
  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="caption" tone="secondary">
        Portions are sized to match the original item’s {state.matchedOn}.
      </Text>
      {state.choices.map((s) => (
        <Card
          key={s.food.id}
          onPress={() => actions.choose(s.food.id)}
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
      <FormError message={state.saveError} />
    </View>
  );
}

export function MealDetailScreen() {
  const { colors, fields, spacing, radii } = useTheme();
  const { state, actions } = useMealDetailViewModel();
  const { meal: m, online } = state;

  if (!m) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: 'Meal' }} />
        {state.loading ? <CardSkeleton /> : <ErrorState error={state.error} onRetry={actions.retry} />}
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        m.status === 'planned' ? (
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button title="✓ Mark as eaten" accessibilityLabel="Mark as eaten" style={{ flex: 1, borderRadius: radii.pill, paddingHorizontal: spacing.md }} onPress={actions.complete} />
            <Button title="Skip" variant="ghost" fullWidth={false} style={{ borderRadius: radii.pill }} onPress={actions.skip} />
          </View>
        ) : (
          <Button title="Undo" variant="secondary" style={{ borderRadius: radii.pill }} onPress={actions.undo} />
        )
      }>
      <Stack.Screen options={{ headerShown: true, title: slotLabel(m) }} />
      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <MealPhoto meal={m} size={200} />
        <Text variant="caption" tone="secondary">
          {longDate(m.date)} · {clock12(m.scheduled_time)}
        </Text>
        <Title align="center">{m.name}</Title>
        {m.description ? (
          <Text tone="secondary" align="center">
            {m.description}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', justifyContent: 'center' }}>
          <Pill label={MEAL_STATUS[m.status].label} tone={m.status === 'completed' ? 'success' : 'neutral'} />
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
        {state.hasEstimates ? (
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
              title="Swap this food"
              size="sm"
              variant="ghost"
              fullWidth={false}
              disabled={!online}
              onPress={() => actions.openSwap(it.id)}
            />
          ) : null}
          {state.swapping === it.id ? (
            <BottomSheet visible onClose={actions.closeSwap} title={`Swap ${it.food_name}`} stands={<Sticker name="pot" size={84} />}>
              <SubstitutePicker mealId={m.id} itemId={it.id} onDone={actions.closeSwap} />
            </BottomSheet>
          ) : null}
        </Card>
      ))}

      <Button
        title={m.is_favourite ? '★ Remove from favourites' : '☆ Add to favourites'}
        variant="secondary"
        loading={state.savingFavourite}
        disabled={!online}
        onPress={actions.toggleFavourite}
      />
      <FormError message={state.favouriteError} />
      <Text variant="caption" tone="secondary" style={{ color: colors.textSecondary }}>
        Nutrition values are estimates for general guidance, not medical advice.
      </Text>
    </Screen>
  );
}
