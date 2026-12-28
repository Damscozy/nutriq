import { View } from 'react-native';
import { ChoiceChips, FieldGroup } from '@/components/forms/fields';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { TimeField } from '@/components/ui/TimeField';
import { Wrap } from '@/components/ui/Wrap';
import { MEAL_SIZES, SNACK_PREFERENCES } from '@/constants/profile-options';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/theme';
import type { MealSlotConfig, ProfileMealRoutine } from '@/types/api';

import type { SectionEditorProps } from '../../../domain/models/onboarding';
import { useMealRoutineSectionViewModel } from '../../viewmodels/useSectionViewModels';
import { Stack } from './Stack';

function SlotRow({ slot, onChange, onRemove }: { slot: MealSlotConfig; onChange: (s: MealSlotConfig) => void; onRemove?: () => void }) {
  const { spacing } = useTheme();
  const { tight } = useResponsive();
  return (
    <Card style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>{slot.label || 'Meal'}</Text>
        <Switch value={slot.enabled} onValueChange={(enabled) => onChange({ ...slot, enabled })} accessibilityLabel={`Include ${slot.label || 'this meal'}`} />
      </View>
      {slot.enabled ? (
        <View style={tight ? { gap: spacing.sm } : { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
          {slot.slot === 'custom' ? (
            <View style={tight ? undefined : { flex: 1.4 }}>
              <TextField label="Name" icon="pencil" value={slot.label} onChangeText={(label) => onChange({ ...slot, label })} maxLength={40} />
            </View>
          ) : null}
          <View style={tight ? undefined : { flex: 1 }}>
            <TimeField label="Time" value={slot.time} onTime={(time) => onChange({ ...slot, time })} accessibilityLabel={`${slot.label} time`} />
          </View>
        </View>
      ) : null}
      {onRemove ? <Button title="Remove" variant="ghost" size="sm" fullWidth={false} onPress={onRemove} /> : null}
    </Card>
  );
}

export function MealRoutineSection({ value, onChange, errors }: SectionEditorProps<ProfileMealRoutine>) {
  const { spacing } = useTheme();
  const { tight } = useResponsive();
  const prefs = value.meal_preferences;
  const { state, actions } = useMealRoutineSectionViewModel({ value, onChange });
  return (
    <Stack>
      <FieldGroup title="How many meals a day?" error={errors.meal_frequency}>
        <Wrap>
          {([2, 3, 4, 5] as const).map((n) => (
            <Chip key={n} label={`${n} meals`} selected={value.meal_frequency === n} onPress={() => actions.setFrequency(n)} />
          ))}
          <Chip label="Custom" selected={value.meal_frequency === null} onPress={actions.setCustomFrequency} />
        </Wrap>
      </FieldGroup>
      <FieldGroup title="Meal times" hint={`Your local time (${value.timezone}), from your phone.`} error={errors.meal_slots}>
        {value.meal_slots.map((s, i) => (
          <SlotRow
            key={`${s.slot}-${i}`}
            slot={s}
            onChange={(next) => actions.updateSlot(i, next)}
            onRemove={s.slot === 'custom' ? () => actions.removeSlot(i) : undefined}
          />
        ))}
        {state.canAdd ? (
          <Button title="Add a custom meal" variant="ghost" onPress={actions.addSlot} />
        ) : null}
      </FieldGroup>
      <FieldGroup title="Meal sizes (optional)" error={errors.meal_preferences}>
        {(['breakfast', 'lunch', 'dinner'] as const).map((m) => (
          <View key={m} style={{ gap: spacing.xs }}>
            <Text variant="label">{m === 'breakfast' ? 'Breakfast' : m === 'lunch' ? 'Lunch' : 'Dinner'}</Text>
            <ChoiceChips options={MEAL_SIZES} value={prefs[m]} onChange={(v) => actions.setPreference({ [m]: v ?? undefined })} clearable />
          </View>
        ))}
        <View style={{ gap: spacing.xs }}>
          <Text variant="label">Snacks</Text>
          <ChoiceChips options={SNACK_PREFERENCES} value={prefs.snacks} onChange={(v) => actions.setPreference({ snacks: v ?? undefined })} clearable />
        </View>
      </FieldGroup>
      <View style={{ flexDirection: tight ? 'column' : 'row', gap: spacing.sm }}>
        <View style={tight ? undefined : { flex: 1 }}>
          <TimeField label="Usually wake at" start="06:30" value={value.wake_time} onTime={(wake_time) => onChange({ wake_time })} error={errors.wake_time} />
        </View>
        <View style={tight ? undefined : { flex: 1 }}>
          <TimeField label="Usually sleep at" start="22:30" value={value.sleep_time} onTime={(sleep_time) => onChange({ sleep_time })} error={errors.sleep_time} />
        </View>
      </View>
    </Stack>
  );
}
