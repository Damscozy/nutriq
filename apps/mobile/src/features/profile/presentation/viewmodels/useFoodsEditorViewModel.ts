import { router } from 'expo-router';
import { useState } from 'react';

import { errorMessage } from '@/core/domain/errors';
import type { Preferences } from '@/types/api';

import { addIngredient, type FoodRef } from '../../domain/usecases/profile';
import { useFoodsByIds, usePreferencesQuery, useProfile, useUpdatePreferences } from '../queries';

/** Waits for the saved foods and their names, which the form starts from. */
export function useFoodsEditorViewModel() {
  const prefs = usePreferencesQuery();
  const ids = [...(prefs.data?.favourite_food_ids ?? []), ...(prefs.data?.disliked_food_ids ?? [])];
  const foods = useFoodsByIds(ids);
  const ready = prefs.data && (ids.length === 0 || foods.data);
  return {
    state: {
      initial: ready ? { preferences: prefs.data, names: new Map((foods.data?.items ?? []).map((f) => [f.id, f.name])) } : null,
      error: prefs.isError || foods.isError ? (prefs.error ?? foods.error) : null,
    },
    actions: { retry: () => void (prefs.isError ? prefs.refetch() : foods.refetch()) },
  };
}

export function useFoodsFormViewModel(preferences: Preferences, names: Map<string, string>) {
  const country = useProfile().data?.country_code ?? 'NG';
  const save = useUpdatePreferences();
  const toRefs = (ids: string[]): FoodRef[] => ids.map((id) => ({ id, name: names.get(id) ?? 'Food' }));
  const [favourites, setFavourites] = useState(() => toRefs(preferences.favourite_food_ids));
  const [disliked, setDisliked] = useState(() => toRefs(preferences.disliked_food_ids));
  const [excluded, setExcluded] = useState(preferences.excluded_ingredients);
  const [ingredient, setIngredient] = useState('');
  return {
    state: { country, favourites, disliked, excluded, ingredient, canAdd: ingredient.trim().length > 0, saving: save.isPending, error: save.error ? errorMessage(save.error) : null },
    actions: {
      setFavourites,
      setDisliked,
      setIngredient,
      addIngredient: () => {
        setExcluded(addIngredient(excluded, ingredient));
        setIngredient('');
      },
      removeIngredient: (i: string) => setExcluded(excluded.filter((x) => x !== i)),
      save: () =>
        save.mutate(
          {
            favourite_food_ids: favourites.map((f) => f.id),
            disliked_food_ids: disliked.map((f) => f.id),
            excluded_ingredients: excluded,
            intolerances: preferences.intolerances,
          },
          { onSuccess: () => router.back() },
        ),
    },
  };
}
