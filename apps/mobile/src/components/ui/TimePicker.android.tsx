import { Host, TimePickerDialog } from '@expo/ui/jetpack-compose';

import { useTheme } from '@/theme';
import type { TimePickerProps } from './TimePicker';

/** Android's clock dialog with AM and PM, in the app's colours. */
export function TimePicker({ value, onPick, onClose }: TimePickerProps) {
  const { colors, scheme } = useTheme();
  return (
    <Host colorScheme={scheme}>
      <TimePickerDialog
        initialDate={value.toISOString()}
        is24Hour={false}
        showVariantToggle
        confirmButtonLabel="Set time"
        dismissButtonLabel="Cancel"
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
        onDateSelected={onPick}
        onDismissRequest={onClose}
      />
    </Host>
  );
}
