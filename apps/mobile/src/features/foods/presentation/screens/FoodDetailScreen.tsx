import { Stack } from 'expo-router';
import { View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { TextButton } from '@/components/ui/TextButton';
import { Pill } from '@/components/ui/Pill';
import { Wrap } from '@/components/ui/Wrap';
import { Title } from '@/components/ui/motion';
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
import { allergenLabel, FOOD_TYPE_LABELS } from '../../domain/usecases/portion';
import { useFoodDetailViewModel, useFoodPortionViewModel } from '../viewmodels/useFoodDetailViewModel';

const LANGUAGES: Record<string, string> = { en: 'English', yo: 'Yoruba', ig: 'Igbo', ha: 'Hausa', pcm: 'Nigerian Pidgin', fr: 'French' };

export function FoodDetailScreen() {
  const { state, actions } = useFoodDetailViewModel();
  return (
    <>
      <Stack.Screen options={{ title: state.title, headerShown: true, headerBackTitle: 'Foods' }} />
      {state.food && state.servings ? (
        <FoodDetailBody food={state.food} servings={state.servings} />
      ) : (
        <Screen edges={['bottom']}>
          {state.loading ? (
            <>
              <CardSkeleton />
              <CardSkeleton />
            </>
          ) : (
            <ErrorState error={state.error} onRetry={actions.retry} title="Couldn't load this food" />
          )}
        </Screen>
      )}
    </>
  );
}

function FoodDetailBody({ food, servings }: { food: FoodDetail; servings: FoodServings }) {
  const { spacing } = useTheme();
  const { state, actions } = useFoodPortionViewModel(food, servings);
  const { grams, nutrients, hasData, suitable, notSuitable, otherNames } = state;

  return (
    <Screen edges={['bottom']} keyboard>
      <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
        <FoodImage uri={food.image_url} name={food.name} size={88} />
        <View style={{ flex: 1, gap: spacing.xxs }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs }}>
            <View style={{ flex: 1 }}>
              <Title>{food.name}</Title>
            </View>
            <FavouriteButton active={state.isFavourite} disabled={state.savingFavourite} onPress={actions.toggleFavourite} />
          </View>
          {food.local_names.length > 0 ? (
            <Text variant="caption" tone="secondary">
              Also called {food.local_names.join(', ')}
            </Text>
          ) : null}
          <Wrap>
            <Pill label={food.category_name} />
            {food.cuisine ? <Pill label={food.cuisine} tone="info" /> : null}
            {food.preparation_method_detail ? <Pill label={food.preparation_method_detail.name} /> : null}
            <Pill label={FOOD_TYPE_LABELS[food.food_type] ?? food.food_type} />
            {food.region ? <Pill label={food.region} /> : null}
          </Wrap>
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
            <ServingSizeSelector servings={servings.servings} conversions={servings.conversions} value={state.selection} onChange={actions.select} />
            {grams === null ? (
              <Text tone="error">Enter an amount greater than zero.</Text>
            ) : (
              <>
                <NutritionSummary nutrients={nutrients} grams={grams} />
                <MacroBreakdown nutrients={nutrients} />
              </>
            )}
          </>
        ) : (
          <Text>
            {"We don't have reliable nutrition values for this food yet, so none are shown. It can't be added to calculated plans until values from a trusted source are reviewed."}
          </Text>
        )}
      </Card>
      {hasData && grams !== null ? <NutrientTable nutrients={nutrients} missing={food.missing_nutrients} names={state.nutrientNames} /> : null}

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
          <Wrap>
            {suitable.map((d) => (
              <Pill key={d.code} label={d.name} tone="success" />
            ))}
          </Wrap>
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
          {food.ingredient_details.map((i) => {
            const line = `• ${i.name}${i.quantity !== null && i.unit ? ` · ${i.quantity} ${i.unit}` : ''}`;
            const { food_id: id } = i;
            return id ? (
              <TextButton key={i.position} role="link" variant="body" title={line} onPress={() => actions.openFood(id)} />
            ) : (
              <Text key={i.position}>{line}</Text>
            );
          })}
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
            {s.url ? <TextButton role="link" variant="caption" title={s.url} onPress={() => actions.openSource(s.url as string)} /> : null}
          </View>
        ))}
        {state.sourceRecord ? (
          <Text variant="caption" tone="secondary">
            Record: {state.sourceRecord}
          </Text>
        ) : null}
      </Card>
      {state.inHousehold ? <TextButton variant="body" align="center" title="Check this for my household" onPress={actions.checkForHousehold} /> : null}
      <TextButton variant="body" align="center" title="Something wrong with this food? Tell us" onPress={actions.reportProblem} />
    </Screen>
  );
}
