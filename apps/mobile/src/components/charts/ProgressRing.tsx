import { memo } from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { useTheme } from '@/theme';
import { Text } from '../ui/Text';

/** Circular progress used for calories and hydration. Pure SVG, memoised for cheap re-renders. */
export const ProgressRing = memo(function ProgressRing({
  value,
  size = 120,
  stroke = 12,
  color,
  center,
  caption,
  label,
}: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  center?: string;
  caption?: string;
  label: string;
}) {
  const { colors } = useTheme();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.track} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color ?? colors.primary}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={c * (1 - v)}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {center ? <Text variant="h2" maxFontSizeMultiplier={1.2}>{center}</Text> : null}
      {caption ? (
        <Text variant="caption" tone="secondary" maxFontSizeMultiplier={1.2}>
          {caption}
        </Text>
      ) : null}
    </View>
  );
});
