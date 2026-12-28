import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { Pill } from '@/components/ui/Pill';
import { useTheme } from '@/theme';
import type { FoodDetail, FoodServings } from '@/types/api';
import {
  EligibilityCard,
  FavouriteButton,
  FoodImage,
  FoodVerificationBadge,
  MacroBreakdown,
  NutrientTable,
  NutritionSummary,
  ServingSizeSelector,
} from '../components';
import { useHousehold } from '@/features/households/presentation/queries';

import { useFoodDetail, useFoodServings, useRecordFoodView, useToggleFavourite } from '../queries';
import { allergenLabel, defaultSelection, FOOD_TYPE_LABELS, gramsFor, scaleNutrients, type PortionSelection } from '../../domain/usecases/portion';

const LANGUAGES: Record<string, string> = { en: 'English', yo: 'Yoruba', ig: 'Igbo', ha: 'Hausa', pcm: 'Nigerian Pidgin', fr: 'French' };

export function FoodDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const detail = useFoodDetail(id ?? '');
  const servings = useFoodServings(id ?? '');
  useRecordFoodView(detail.data);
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

/** Shown only to people in a household. */
function HouseholdCheckLink({ foodId }: { foodId: string }) {
  const household = useHousehold();
  if (!household.data) return null;
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/household/food/[id]', params: { id: foodId } })}>
      <Text tone="primary" align="center">
        Check this for my household
      </Text>
    </Pressable>
  );
}

export function FoodDetailBody({ food, servings }: { food: FoodDetail; servings: FoodServings }) {
  const { spacing } = useTheme();
  const [selection, setSelection] = useState<PortionSelection>(() => defaultSelection(servings.servings));
  const grams = gramsFor(selection, servings.servings, servings.conversions);
  const scaled = useMemo(() => (grams === null ? [] : scaleNutrients(food.nutrients, grams, servings.conversions)), [food.nutrients, grams, servings.conversions]);
  const names = useMemo(() => Object.fromEntries(food.nutrient_definitions.map((d) => [d.code, d.name])), [food.nutrient_definitions]);
  const favourite = useToggleFavourite(food.id);
  const isFav = food.is_favourite === true;
  const suitable = food.dietary_attributes.filter((a) => a.value);
  const notSuitable = food.dietary_attributes.filter((a) => !a.value && ['vegan', 'vegetarian', 'pescatarian', 'halal'].includes(a.code));
  const otherNames = food.translations.filter((t) => t.language_code !== 'en' || t.region);
  const sourceName = (sid: string) => food.sources.find((s) => s.id === sid)?.name ?? 'Unknown source';
  const hasData = food.nutrients.length > 0;

  return (
    <Screen edges={['bottom']} keyboard>
      <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
        <FoodImage uri={food.image_url} name={food.name} size={88} />
        <View style={{ flex: 1, gap: spacing.xxs }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs }}>
            <Text variant="h1" accessibilityRole="header" style={{ flex: 1 }}>
              {food.name}
            </Text>
            <FavouriteButton active={isFav} disabled={favourite.isPending} onPress={() => favourite.mutate(!isFav)} />
          </View>
          {food.local_names.length > 0 ? (
            <Text variant="caption" tone="secondary">
              Also called {food.local_names.join(', ')}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            <Pill label={food.category_name} />
            {food.cuisine ? <Pill label={food.cuisine} tone="info" /> : null}
            {food.preparation_method_detail ? <Pill label={food.preparation_method_detail.name} /> : null}
            <Pill label={FOOD_TYPE_LABELS[food.food_type] ?? food.food_type} />
            {food.region ? <Pill label={food.region} /> : null}
          </View>
        </View>
      </View>

      {food.eligibility ? <EligibilityCard eligibility={food.eligibility} /> : null}

      {food.description ? <Text>{food.description}</Text> : null}

      <Card style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm }}>
          <Text variant="h2">Nutrition</Text>
          <FoodVerificationBadge verification={food.verification} />
        </View>
        <Text variant="caption" tone="secondary">
          {food.verification.summary}
        </Text>
        {hasData ? (
          <>
            <ServingSizeSelector servings={servings.servings} conversions={servings.conversions} value={selection} onChange={setSelection} />
            {grams === null ? (
              <Text tone="error">Enter an amount greater than zero.</Text>
            ) : (
              <>
                <NutritionSummary nutrients={scaled} grams={grams} />
                <MacroBreakdown nutrients={scaled} />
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
        {food.allergen_status === 'incomplete' ? (
          <Text tone="warning" testID="allergen-incomplete">
            Allergen information for this food is incomplete. Do not assume it is free of any allergen.
          </Text>
        ) : null}
        {food.allergen_details.length === 0 ? (
          food.allergen_status !== 'incomplete' ? (
            <Text tone="secondary">No common allergens are recorded for this food. Recipes and brands vary, so check labels if you have an allergy.</Text>
          ) : null
        ) : (
          food.allergen_details.map((a) => (
            <Text key={`${a.allergen}-${a.via ?? ''}`}>
              {a.presence === 'contains' ? 'Contains' : 'May contain'} {allergenLabel(a.allergen).toLowerCase()}
              {a.via ? ` (from ${a.via})` : ''}
              {a.notes ? `. ${a.notes}` : ''}
            </Text>
          ))
        )}
        {food.allergen_status === 'derived' && food.allergen_details.length > 0 ? (
          <Text variant="caption" tone="secondary">
            Based on the typical recipe, not a verified label.
          </Text>
        ) : null}
      </Card>

      {suitable.length > 0 || notSuitable.length > 0 ? (
        <View style={{ gap: spacing.xs }}>
          {suitable.length > 0 ? <Text variant="h2">Suitable for</Text> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {suitable.map((d) => (
              <Pill key={d.code} label={d.name} tone="success" />
            ))}
          </View>
          {notSuitable.length > 0 ? (
            <Text variant="caption" tone="secondary">
              Not {notSuitable.map((d) => d.name.toLowerCase()).join(', ')}.
            </Text>
          ) : null}
          {food.dietary_attributes.some((d) => d.basis === 'derived') ? (
            <Text variant="caption" tone="secondary">
              Worked out from the ingredients and allergens on record; not independently certified.
            </Text>
          ) : null}
        </View>
      ) : null}

      {otherNames.length > 0 ? (
        <Card style={{ gap: spacing.xs }}>
          <Text variant="h2">Other names</Text>
          {otherNames.map((t) => (
            <Text key={`${t.language_code}-${t.region ?? ''}`}>
              {LANGUAGES[t.language_code] ?? t.language_code}
              {t.region ? ` (${t.region})` : ''}: {[t.display_name, ...t.alternative_names].join(', ')}
            </Text>
          ))}
        </Card>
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
                <Text tone="primary">
                  • {i.name}
                  {i.quantity !== null && i.unit ? ` · ${i.quantity} ${i.unit}` : ''}
                </Text>
              </Pressable>
            ) : (
              <Text key={i.position}>
                • {i.name}
                {i.quantity !== null && i.unit ? ` · ${i.quantity} ${i.unit}` : ''}
              </Text>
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
            {s.licence ? (
              <Text variant="caption" tone="secondary">
                Licence: {s.licence}
              </Text>
            ) : null}
            {s.attribution ? (
              <Text variant="caption" tone="secondary">
                {s.attribution}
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
      <HouseholdCheckLink foodId={food.id} />
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/feedback/food/[id]', params: { id: food.id, name: food.name } })}>
        <Text tone="primary" align="center">
          Something wrong with this food? Tell us
        </Text>
      </Pressable>
    </Screen>
  );
}
