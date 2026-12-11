import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';
import { Text } from './Text';

/**
 * Discrete slider made of tappable stops (no gesture library, works with screen readers): the track fills up to the
 * chosen stop, which shows its value in a round knob. Tapping the chosen stop again clears it when `clearable`.
 */
export const StepSlider = memo(function StepSlider({
  min,
  max,
  value,
  onChange,
  label,
  clearable,
}: {
  min: number;
  max: number;
  value: number | null;
  onChange: (v: number | null) => void;
  label: string;
  clearable?: boolean;
}) {
  const { colors, radii } = useTheme();
  const stops = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  return (
    <View
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={value == null ? { text: 'Not set' } : { min, max, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const cur = value ?? min - 1;
        if (e.nativeEvent.actionName === 'increment') onChange(Math.min(max, cur + 1));
        if (e.nativeEvent.actionName === 'decrement') onChange(Math.max(min, cur - 1));
      }}
      style={[styles.track, { borderRadius: radii.pill, backgroundColor: colors.surface, borderColor: colors.border }]}>
      {stops.map((n) => {
        const filled = value != null && n < value;
        const chosen = value === n;
        return (
          <Pressable
            key={n}
            accessibilityRole="button"
            accessibilityLabel={`${n}`}
            onPress={() => onChange(clearable && chosen ? null : n)}
            style={[styles.stop, filled && { backgroundColor: colors.primary, opacity: 0.35 + (0.5 * (n - min + 1)) / (max - min + 1) }]}>
            {chosen ? (
              <View style={[styles.knob, { backgroundColor: colors.primary, borderColor: colors.surface }]}>
                <Text variant="bodyStrong" style={{ color: colors.onPrimary }}>
                  {n}
                </Text>
              </View>
            ) : (
              <View style={[styles.dot, { backgroundColor: filled ? colors.onPrimary : colors.border }]} />
            )}
          </Pressable>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  track: { flexDirection: 'row', height: 52, borderWidth: 1, overflow: 'hidden', alignItems: 'center' },
  stop: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  knob: { width: 46, height: 46, borderRadius: 23, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
});
