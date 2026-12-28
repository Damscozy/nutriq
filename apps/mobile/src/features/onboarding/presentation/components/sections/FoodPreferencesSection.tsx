import { FieldGroup, MultiChips } from '@/components/forms/fields';
import { TextField } from '@/components/ui/TextField';
import { FOOD_CATEGORIES } from '@/constants/profile-options';
import type { ProfileFoodPreferences } from '@/types/api';

import type { SectionEditorProps } from '../../../domain/models/onboarding';
import { Stack } from './Stack';

export function FoodPreferencesSection({ value, onChange, errors }: SectionEditorProps<ProfileFoodPreferences>) {
  return (
    <Stack>
      <FieldGroup title="What do you enjoy eating?" hint="Pick as many as you like. We lean towards these when suggesting meals." error={errors.food_categories}>
        <MultiChips options={FOOD_CATEGORIES} value={value.food_categories} onChange={(food_categories) => onChange({ food_categories })} />
      </FieldGroup>
      <TextField
        label="Anything else we should know? (optional)"
        icon="heart"
        placeholder="e.g. I love efo riro, not a fan of okra"
        value={value.food_preference_notes ?? ''}
        onChangeText={(t) => onChange({ food_preference_notes: t })}
        error={errors.food_preference_notes}
        multiline
        maxLength={500}
      />
    </Stack>
  );
}
