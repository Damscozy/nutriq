import { Stack } from 'expo-router';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { Wrap } from '@/components/ui/Wrap';
import { useTheme } from '@/theme';
import type { Preferences } from '@/types/api';

import { useFoodsEditorViewModel, useFoodsFormViewModel } from '../viewmodels/useFoodsEditorViewModel';
import { FoodPicker } from './FoodPicker';

/** Favourite and disliked catalogue foods plus free-text ingredients to avoid (PUT /preferences). */
export function FoodsEditor() {
  const { state, actions } = useFoodsEditorViewModel();
  return (
    <Screen keyboard>
      <Stack.Screen options={{ headerShown: true, title: 'Favourite and avoided foods' }} />
      {state.initial ? <Form {...state.initial} /> : state.error ? <ErrorState error={state.error} onRetry={actions.retry} /> : <CardSkeleton />}
    </Screen>
  );
}

function Form({ preferences, names }: { preferences: Preferences; names: Map<string, string> }) {
  const { spacing } = useTheme();
  const { state, actions } = useFoodsFormViewModel(preferences, names);
  const { country, favourites, disliked } = state;

  return (
    <View style={{ gap: spacing.xl }}>
      <Text tone="secondary">Favourites are suggested more often. Disliked foods and ingredients you avoid are left out of plans.</Text>
      <FoodPicker label="Favourite foods" selected={favourites} onChange={actions.setFavourites} country={country} exclude={disliked} />
      <FoodPicker label="Foods you dislike" selected={disliked} onChange={actions.setDisliked} country={country} exclude={favourites} />
      <View style={{ gap: spacing.sm }}>
        <Text variant="bodyStrong">Ingredients to avoid</Text>
        <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <TextField label="Ingredient" icon="food" placeholder="e.g. pork, pepper" autoCapitalize="none" value={state.ingredient} onChangeText={actions.setIngredient} onSubmitEditing={actions.addIngredient} returnKeyType="done" />
          </View>
          <Button title="Add" variant="secondary" fullWidth={false} onPress={actions.addIngredient} disabled={!state.canAdd} />
        </View>
        <Wrap>
          {state.excluded.map((i) => (
            <Chip key={i} label={i} onRemove={() => actions.removeIngredient(i)} />
          ))}
        </Wrap>
        <Text variant="caption" tone="secondary">
          For allergies, use the Allergies section instead: allergies are enforced as safety rules.
        </Text>
      </View>
      <FormError message={state.error} />
      <Button title="Save changes" loading={state.saving} onPress={actions.save} />
    </View>
  );
}
