import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { Pill } from '@/components/ui/Pill';
import { useProfile } from '@/features/profile/hooks';
import { useTheme } from '@/theme';
import type { FoodDetail, FoodServings } from '@/types/api';
import { FoodImage, MacroBar, NutrientTable, ServingSelector, VerificationBadge } from '../components';
import { useFoodDetail, useFoodServings } from '../hooks';
import { allergenLabel, catalogueAllergen, defaultSelection, gramsFor, scaleNutrients, type PortionSelection } from '../services/portion';

export function FoodDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const detail = useFoodDetail(id ?? '');
  const servings = useFoodServings(id ?? '');
  const title = detail.data?.name ?? 'Food';
  return (
    <>
      <Stack.Screen options={{ title, headerShown: true, headerBackTitle: 'Foods' }} />
      {detail.isPending || servings.isPending ? (
        <Screen edges={['bottom']}>
          <CardSkeleton />
          <CardSkeleton />
        </Screen>
      ) : detail.isError || servings.isError ? (
        <Screen edges={['bottom']}>
          <ErrorState
            error={detail.error ?? servings.error}
            onRetry={() => {
              void detail.refetch();
              void servings.refetch();
            }}
            title="Couldn't load this food"
          />
        </Screen>
      ) : (
        <FoodDetailBody food={detail.data} servings={servings.data} />
      )}
    </>
  );
}

export function FoodDetailBody({ food, servings }: { food: FoodDetail; servings: FoodServings }) {
  const { spacing } = useTheme();
  const [selection, setSelection] = useState<PortionSelection>(() => defaultSelection(servings.servings));
  const grams = gramsFor(selection, servings.servings, servings.conversions);
  const scaled = useMemo(() => (grams === null ? [] : scaleNutrients(food.nutrients, grams, servings.conversions)), [food.nutrients, grams, servings.conversions]);
  const names = useMemo(() => Object.fromEntries(food.nutrient_definitions.map((d) => [d.code, d.name])), [food.nutrient_definitions]);
  const profile = useProfile();
  const mine = new Set((profile.data?.allergies ?? []).filter((a) => a.allergen !== 'custom').map((a) => catalogueAllergen(a.allergen)));
  const conflicts = food.allergen_details.filter((a) => mine.has(a.allergen));
  const sourceName = (sid: string) => food.sources.find((s) => s.id === sid)?.name ?? 'Unknown source';
  const hasData = food.nutrients.length > 0;

  return (
    <Screen edges={['bottom']} keyboard>
      <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
        <FoodImage uri={food.image_url} name={food.name} size={88} />
        <View style={{ flex: 1, gap: spacing.xxs }}>
          <Text variant="h1" accessibilityRole="header">
            {food.name}
          </Text>
          {food.local_names.length > 0 ? (
            <Text variant="caption" tone="secondary">
              Also called {food.local_names.join(', ')}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            <Pill label={food.category_name} />
            {food.cuisine ? <Pill label={food.cuisine} tone="info" /> : null}
            {food.preparation_method_detail ? <Pill label={food.preparation_method_detail.name} /> : null}
            <Pill label={food.food_type === 'prepared_meal' ? 'Dish' : 'Ingredient'} />
          </View>
        </View>
      </View>

      {conflicts.length > 0 ? (
        <Card style={{ gap: spacing.xs }}>
          <Text variant="bodyStrong" tone="error" accessibilityRole="alert">
            Contains your allergen: {conflicts.map((c) => allergenLabel(c.allergen)).join(', ')}
          </Text>
          <Text variant="caption" tone="secondary">
            Based on your profile. Recipes vary, so always check ingredients.
          </Text>
        </Card>
      ) : null}

      {food.description ? <Text>{food.description}</Text> : null}

      <Card style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm }}>
          <Text variant="h2">Nutrition</Text>
          <VerificationBadge verification={food.verification} />
        </View>
        <Text variant="caption" tone="secondary">
          {food.verification.summary}
        </Text>
        {hasData ? (
          <>
            <ServingSelector servings={servings.servings} conversions={servings.conversions} value={selection} onChange={setSelection} />
            {grams === null ? (
              <Text tone="error">Enter an amount greater than zero.</Text>
            ) : (
              <>
                <Text variant="label" accessibilityLiveRegion="polite" testID="portion-grams">
                  For {Math.round(grams * 10) / 10} g
                </Text>
                <MacroBar nutrients={scaled} />
              </>
            )}
          </>
        ) : (
          <Text>
            {"We don't have reliable nutrition values for this food yet, so none are shown. It can't be added to calculated plans until values from a trusted source are reviewed."}
          </Text>
        )}
      </Card>
      {hasData && grams !== null ? <NutrientTable nutrients={scaled} missing={food.missing_nutrients} names={names} /> : null}

      <Card style={{ gap: spacing.xs }}>
        <Text variant="h2">Allergens</Text>
        {food.allergen_details.length === 0 ? (
          <Text tone="secondary">No common allergens are recorded for this food. Recipes and brands vary, so check labels if you have an allergy.</Text>
        ) : (
          food.allergen_details.map((a) => (
            <Text key={a.allergen}>
              {a.presence === 'contains' ? 'Contains' : 'May contain'} {allergenLabel(a.allergen).toLowerCase()}
              {a.notes ? ` (${a.notes})` : ''}
            </Text>
          ))
        )}
      </Card>

      {food.dietary_attributes.length > 0 ? (
        <View style={{ gap: spacing.xs }}>
          <Text variant="h2">Suitable for</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {food.dietary_attributes
              .filter((d) => d !== 'other')
              .map((d) => (
                <Pill key={d} label={d.charAt(0).toUpperCase() + d.slice(1)} tone="success" />
              ))}
          </View>
        </View>
      ) : null}

      {food.ingredient_details.length > 0 ? (
        <Card style={{ gap: spacing.xs }}>
          <Text variant="h2">Ingredients</Text>
          {food.ingredient_details.map((i) =>
            i.food_id ? (
              <Pressable
                key={i.position}
                accessibilityRole="link"
                onPress={() => router.push({ pathname: '/foods/[id]', params: { id: i.food_id as string } })}>
                <Text tone="primary">• {i.name}</Text>
              </Pressable>
            ) : (
              <Text key={i.position}>• {i.name}</Text>
            ),
          )}
        </Card>
      ) : null}

      <Card style={{ gap: spacing.xs }}>
        <Text variant="h2">Data source</Text>
        {food.sources.length === 0 ? <Text tone="secondary">No source on record.</Text> : null}
        {food.sources.map((s) => (
          <View key={s.id} style={{ gap: 2 }}>
            <Text variant="bodyStrong">{s.name}</Text>
            {s.publisher ? (
              <Text variant="caption" tone="secondary">
                {s.publisher}
                {s.version ? ` · ${s.version}` : ''}
              </Text>
            ) : null}
            {s.url ? (
              <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(s.url as string)}>
                <Text variant="caption" tone="primary">
                  {s.url}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ))}
        {food.nutrients[0]?.source_reference ? (
          <Text variant="caption" tone="secondary">
            Record: {food.nutrients[0].source_reference} ({sourceName(food.nutrients[0].source_id)})
          </Text>
        ) : null}
      </Card>
    </Screen>
  );
}
