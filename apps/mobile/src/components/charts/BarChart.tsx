import { memo, useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme';
import { Text } from '../ui/Text';

export interface Bar {
  key: string;
  label: string;
  value: number;
  /** Optional per-bar goal line (same unit as value). */
  goal?: number;
}

/** One bar, growing from the baseline to its height. */
function Column({ height, color }: { height: number; color: string }) {
  const { radii } = useTheme();
  const h = useSharedValue(0);
  useEffect(() => {
    h.value = withTiming(height, { duration: 500 });
  }, [height, h]);
  const grow = useAnimatedStyle(() => ({ height: h.value }));
  return <Animated.View style={[{ backgroundColor: color, borderRadius: radii.sm }, grow]} />;
}

/**
 * Simple vertical bar chart built from Views. Each bar is an accessibility element announcing its value, so the
 * chart is usable with a screen reader.
 */
export const BarChart = memo(function BarChart({
  bars,
  color,
  height = 120,
  format = (v: number) => String(Math.round(v)),
  showEveryLabel = true,
}: {
  bars: Bar[];
  color: string;
  height?: number;
  format?: (v: number) => string;
  showEveryLabel?: boolean;
}) {
  const { colors, spacing } = useTheme();
  const max = Math.max(1, ...bars.map((b) => Math.max(b.value, b.goal ?? 0)));
  const every = showEveryLabel ? 1 : Math.ceil(bars.length / 7);
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height, gap: bars.length > 14 ? 2 : spacing.xs }}>
        {bars.map((b) => {
          const h = Math.max(2, (b.value / max) * height);
          const goalY = b.goal ? (b.goal / max) * height : null;
          return (
            <View
              key={b.key}
              style={{ flex: 1, height, justifyContent: 'flex-end' }}
              accessible
              accessibilityLabel={`${b.label}: ${format(b.value)}${b.goal ? ` of ${format(b.goal)}` : ''}`}>
              {goalY !== null ? (
                <View style={{ position: 'absolute', left: 0, right: 0, bottom: goalY, height: 1, backgroundColor: colors.textSecondary, opacity: 0.5 }} />
              ) : null}
              <Column height={h} color={b.goal && b.value >= b.goal ? colors.success : color} />
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: bars.length > 14 ? 2 : spacing.xs, marginTop: spacing.xs }}>
        {bars.map((b, i) => (
          <Text key={b.key} variant="caption" tone="secondary" align="center" style={{ flex: 1 }} numberOfLines={1} maxFontSizeMultiplier={1}>
            {i % every === 0 ? b.label : ''}
          </Text>
        ))}
      </View>
    </View>
  );
});
