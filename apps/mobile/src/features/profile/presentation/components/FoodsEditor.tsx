import { Stack, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { errorMessage } from '@/core/domain/errors';
import { useTheme } from '@/theme';
import { useFoodsByIds, usePreferencesQuery, useProfile, useUpdatePreferences } from '../queries';
import { FoodPicker, type FoodRef } from './FoodPicker';

/** Favourite and disliked catalogue foods plus free-text ingredients to avoid (PUT /preferences). */
export function FoodsEditor() {
  const prefs = usePreferencesQuery();
  const ids = [...(prefs.data?.favourite_food_ids ?? []), ...(prefs.data?.disliked_food_ids ?? [])];
  const foods = useFoodsByIds(ids);
  const ready = prefs.data && (ids.length === 0 || foods.data);
  return (
    <Screen keyboard>
      <Stack.Screen options={{ headerShown: true, title: 'Favourite and avoided foods' }} />
      {ready ? (
        <Form names={new Map((foods.data?.items ?? []).map((f) => [f.id, f.name]))} />
      ) : prefs.isError || foods.isError ? (
        <ErrorState error={prefs.error ?? foods.error} onRetry={() => void (prefs.isError ? prefs.refetch() : foods.refetch())} />
      ) : (
        <CardSkeleton />
      )}
    </Screen>
  );
}

function Form({ names }: { names: Map<string, string> }) {
  const { spacing } = useTheme();
  const prefs = usePreferencesQuery().data!;
  const country = useProfile().data?.country_code ?? 'NG';
  const save = useUpdatePreferences();
  const toRefs = (xs: string[]): FoodRef[] => xs.map((id) => ({ id, name: names.get(id) ?? 'Food' }));
  const [favourites, setFavourites] = useState(() => toRefs(prefs.favourite_food_ids));
  const [disliked, setDisliked] = useState(() => toRefs(prefs.disliked_food_ids));
  const [excluded, setExcluded] = useState(prefs.excluded_ingredients);
  const [ingredient, setIngredient] = useState('');
  useEffect(() => save.reset, []); // eslint-disable-line react-hooks/exhaustive-deps

  const addIngredient = () => {
    const v = ingredient.trim().toLowerCase();
    if (v && !excluded.includes(v)) setExcluded([...excluded, v]);
    setIngredient('');
  };
  const submit = () =>
    save.mutate(
      {
        favourite_food_ids: favourites.map((f) => f.id),
        disliked_food_ids: disliked.map((f) => f.id),
        excluded_ingredients: excluded,
        intolerances: prefs.intolerances,
      },
      { onSuccess: () => router.back() },
    );

  return (
    <View style={{ gap: spacing.xl }}>
      <Text tone="secondary">Favourites are suggested more often. Disliked foods and ingredients you avoid are left out of plans.</Text>
      <FoodPicker label="Favourite foods" selected={favourites} onChange={setFavourites} country={country} exclude={disliked} />
      <FoodPicker label="Foods you dislike" selected={disliked} onChange={setDisliked} country={country} exclude={favourites} />
      <View style={{ gap: spacing.sm }}>
        <Text variant="bodyStrong">Ingredients to avoid</Text>
        <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <TextField label="Ingredient" placeholder="e.g. pork, pepper" autoCapitalize="none" value={ingredient} onChangeText={setIngredient} onSubmitEditing={addIngredient} returnKeyType="done" />
          </View>
          <Button title="Add" variant="secondary" fullWidth={false} onPress={addIngredient} disabled={!ingredient.trim()} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {excluded.map((i) => (
            <Chip key={i} label={i} onRemove={() => setExcluded(excluded.filter((x) => x !== i))} />
          ))}
        </View>
        <Text variant="caption" tone="secondary">
          For allergies, use the Allergies section instead: allergies are enforced as safety rules.
        </Text>
      </View>
      <FormError message={save.error ? errorMessage(save.error) : null} />
      <Button title="Save changes" loading={save.isPending} onPress={submit} />
    </View>
  );
}
