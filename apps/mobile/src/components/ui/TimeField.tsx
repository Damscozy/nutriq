import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { sizes, useTheme } from '@/theme';
import { clock12, hhmm } from '@/utils/format';
import { Text } from './Text';
import { TimePicker } from './TimePicker';

interface Props {
  label: string;
  /** HH:MM, as the server stores it. The person sees and picks it with AM and PM. */
  value: string | null;
  onTime: (hhmm: string) => void;
  /** Where the picker opens when there is no time yet. */
  start?: string;
  error?: string;
  accessibilityLabel?: string;
}

const toDate = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  // A fixed day without a clock change, so every time of day exists.
  return new Date(2026, 0, 1, h || 0, m || 0);
};

/** A time that is picked with the phone's own clock, never typed. */
export function TimeField({ label, value, onTime, start = '12:00', error, accessibilityLabel = label }: Props) {
  const { colors, radii, spacing } = useTheme();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <View style={{ gap: spacing.xs }}>
      <Text variant="label">{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityValue={{ text: value ? clock12(value) : 'Not set' }}
        accessibilityHint={error ?? 'Opens the time picker'}
        onPress={() => setOpen(true)}
        style={{
          flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs, minHeight: sizes.inputHeight, borderWidth: 2,
          borderColor: error ? colors.error : open ? colors.primary : colors.border, borderRadius: radii.lg, backgroundColor: colors.surface, paddingHorizontal: spacing.md,
        }}>
        <Text tone={value ? undefined : 'secondary'}>{value ? clock12(value) : 'Set time'}</Text>
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={colors.textSecondary} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5V12l3 2" />
        </Svg>
      </Pressable>
      {error ? (
        <Text variant="caption" tone="error" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      {open ? (
        <TimePicker
          title={accessibilityLabel}
          value={toDate(value || start)}
          onPick={(d) => {
            onTime(hhmm(d));
            close();
          }}
          onClose={close}
        />
      ) : null}
    </View>
  );
}
