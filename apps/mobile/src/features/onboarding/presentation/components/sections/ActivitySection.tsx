import { View } from 'react-native';
import { ChoiceChips, FieldGroup } from '@/components/forms/fields';
import { SelectionCard } from '@/components/ui/SelectionCard';
import { StepSlider } from '@/components/ui/StepSlider';
import { Text } from '@/components/ui/Text';
import { ACTIVITY_LEVELS, WORK_ROUTINES } from '@/constants/profile-options';
import { useTheme } from '@/theme';
import type { ProfileActivity } from '@/types/api';

import type { SectionEditorProps } from '../../../domain/models/onboarding';
import { Stack } from './Stack';

export function ActivitySection({ value, onChange, errors }: SectionEditorProps<ProfileActivity>) {
  const { spacing } = useTheme();
  return (
    <Stack>
      <FieldGroup title="How active is a typical week?" error={errors.activity_level}>
        <View style={{ gap: spacing.sm }} accessibilityRole="radiogroup">
          {ACTIVITY_LEVELS.map((a) => (
            <SelectionCard key={a.value} icon={a.icon} title={a.label} description={a.description} selected={value.activity_level === a.value} onPress={() => onChange({ activity_level: a.value })} />
          ))}
        </View>
      </FieldGroup>
      <FieldGroup title="Weekly training days (optional)" hint="Tap a number. Tap it again to clear." error={errors.exercise_days_per_week}>
        <Text variant="h2" align="center" accessibilityLiveRegion="polite">
          {value.exercise_days_per_week == null
            ? 'Not set'
            : `${value.exercise_days_per_week} ${value.exercise_days_per_week === 1 ? 'day' : 'days'} a week`}
        </Text>
        <StepSlider
          min={0}
          max={7}
          value={value.exercise_days_per_week}
          onChange={(exercise_days_per_week) => onChange({ exercise_days_per_week })}
          label="Exercise days per week"
          clearable
        />
      </FieldGroup>
      <FieldGroup title="Work routine (optional)" error={errors.work_routine}>
        <ChoiceChips options={WORK_ROUTINES} value={value.work_routine} onChange={(work_routine) => onChange({ work_routine })} clearable />
      </FieldGroup>
    </Stack>
  );
}
