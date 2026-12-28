import { DateTimePicker, Host } from '@expo/ui/jetpack-compose';
import { useState } from 'react';
import { useWindowDimensions } from 'react-native';

import { useTheme } from '@/theme';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Sticker } from './Sticker';
import { TextButton } from './TextButton';
import type { TimePickerProps } from './TimePicker';

/** Android's own clock with AM and PM, in the app's sheet and colours. */
export function TimePicker({ title, value, onPick, onClose }: TimePickerProps) {
  const { colors, scheme } = useTheme();
  const { height } = useWindowDimensions();
  const [draft, setDraft] = useState(value);
  // The clock needs about 400 points. A short window starts with the number boxes.
  const [clock, setClock] = useState(height >= 700);
  return (
    <BottomSheet
      visible
      onClose={onClose}
      title={title}
      action={<TextButton title={clock ? 'Type it' : 'Use the clock'} onPress={() => setClock((c) => !c)} />}
      stands={<Sticker name="clock" size={84} />}
      footer={<Button title="Set time" onPress={() => onPick(draft)} />}>
      <Host colorScheme={scheme} matchContents style={{ alignSelf: 'center' }}>
        <DateTimePicker
          // Where it opens. The clock keeps its own time after that.
          initialDate={value.toISOString()}
          displayedComponents="hourAndMinute"
          variant={clock ? 'picker' : 'input'}
          is24Hour={false}
          onDateSelected={(d) => d && setDraft(d)}
          color={colors.primary}
          elementColors={{
            containerColor: colors.surface,
            clockDialColor: colors.surfaceMuted,
            clockDialContentColor: colors.text,
            clockDialSelectedContentColor: colors.onPrimary,
            selectorColor: colors.primary,
            periodSelectorBorderColor: colors.border,
            periodSelectorContainerColor: colors.surface,
            periodSelectorContentColor: colors.text,
            periodSelectorSelectedContainerColor: colors.primary,
            periodSelectorSelectedContentColor: colors.onPrimary,
            timeSelectorContainerColor: colors.surfaceMuted,
            timeSelectorContentColor: colors.text,
            timeSelectorSelectedContainerColor: colors.primary,
            timeSelectorSelectedContentColor: colors.onPrimary,
          }}
        />
      </Host>
    </BottomSheet>
  );
}
