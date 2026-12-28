import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking } from 'react-native';

import { useAppFeature } from '@/features/experiments/presentation/queries';
import { useHousehold } from '@/features/households/presentation/queries';
import type { FoodDetail, FoodServings } from '@/types/api';

import { defaultSelection, gramsFor, scaleNutrients, type PortionSelection } from '../../domain/usecases/portion';
import { openFood } from '../navigation';
import { useFoodDetail, useFoodServings, useRecordFoodView, useToggleFavourite } from '../queries';

/** Diets worth naming when a food does not fit them. */
const MAIN_DIETS = ['vegan', 'vegetarian', 'pescatarian', 'halal'];

export function useFoodDetailViewModel() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const detail = useFoodDetail(id);
  const servings = useFoodServings(id);
  useRecordFoodView(detail.data);
  return {
    state: {
      title: detail.data?.name ?? 'Food',
      loading: detail.isPending || servings.isPending,
      error: detail.error ?? servings.error,
      food: detail.data,
      servings: servings.data,
    },
    actions: {
      retry: () => {
        void detail.refetch();
        void servings.refetch();
      },
    },
  };
}

/** One loaded food, scaled to the portion the person picks. */
export function useFoodPortionViewModel(food: FoodDetail, servings: FoodServings) {
  const [selection, setSelection] = useState<PortionSelection>(() => defaultSelection(servings.servings));
  const favourite = useToggleFavourite(food.id);
  const households = useAppFeature('households');
  const household = useHousehold(households);
  const grams = gramsFor(selection, servings.servings, servings.conversions);
  const nutrients = useMemo(() => (grams === null ? [] : scaleNutrients(food.nutrients, grams, servings.conversions)), [food.nutrients, grams, servings.conversions]);
  const nutrientNames = useMemo(() => Object.fromEntries(food.nutrient_definitions.map((d) => [d.code, d.name])), [food.nutrient_definitions]);
  const isFavourite = food.is_favourite === true;
  const record = food.nutrients[0];
  return {
    state: {
      selection,
      grams,
      nutrients,
      nutrientNames,
      hasData: food.nutrients.length > 0,
      isFavourite,
      savingFavourite: favourite.isPending,
      suitable: food.dietary_attributes.filter((a) => a.value),
      notSuitable: food.dietary_attributes.filter((a) => !a.value && MAIN_DIETS.includes(a.code)),
      otherNames: food.translations.filter((t) => t.language_code !== 'en' || t.region),
      sourceRecord: record?.source_reference
        ? `${record.source_reference} (${food.sources.find((s) => s.id === record.source_id)?.name ?? 'Unknown source'})`
        : null,
      inHousehold: households && !!household.data,
    },
    actions: {
      select: setSelection,
      toggleFavourite: () => favourite.mutate(!isFavourite),
      openFood,
      openSource: (url: string) => void Linking.openURL(url),
      checkForHousehold: () => router.push({ pathname: '/household/food/[id]', params: { id: food.id } }),
      reportProblem: () => router.push({ pathname: '/feedback/food/[id]', params: { id: food.id, name: food.name } }),
    },
  };
}
