import { View } from 'react-native';
import { FieldGroup, MultiChips } from '@/components/forms/fields';
import { SelectionCard } from '@/components/ui/SelectionCard';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { GOALS, SECONDARY_GOALS } from '@/constants/profile-options';
import { useTheme } from '@/theme';
import type { ProfileGoals } from '@/types/api';

import type { SectionEditorProps } from '../../../domain/models/onboarding';
import { Stack } from './Stack';

export function GoalsSection({ value, onChange, errors }: SectionEditorProps<ProfileGoals>) {
  const { spacing } = useTheme();
  return (
    <Stack>
      <FieldGroup title="Main goal" error={errors.goal}>
        <View style={{ gap: spacing.sm }} accessibilityRole="radiogroup">
          {GOALS.map((g) => (
            <SelectionCard key={g.value} icon={g.icon} title={g.label} description={g.description} selected={value.goal === g.value} onPress={() => onChange({ goal: g.value })} />
          ))}
        </View>
      </FieldGroup>
      <FieldGroup title="Anything else? (optional)" hint="Pick any that matter to you." error={errors.secondary_goals}>
        <MultiChips options={SECONDARY_GOALS} value={value.secondary_goals} onChange={(secondary_goals) => onChange({ secondary_goals })} />
      </FieldGroup>
      <TextField
        label="In your own words (optional)"
        icon="target"
        placeholder="e.g. I want more energy for work and to stop skipping breakfast"
        value={value.goal_description ?? ''}
        onChangeText={(t) => onChange({ goal_description: t })}
        error={errors.goal_description}
        multiline
        maxLength={500}
      />
      <Text variant="caption" tone="secondary">
        NutriQ estimates your daily energy needs but does not set a calorie deficit or surplus for you. Speak to a health professional before making large changes.
      </Text>
    </Stack>
  );
}
