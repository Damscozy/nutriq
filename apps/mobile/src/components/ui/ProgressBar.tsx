import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme';

export function ProgressBar({ value, color, height = 8, label }: { value: number; color?: string; height?: number; label?: string }) {
  const { colors, radii } = useTheme();
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(clamped, { duration: 500 });
  }, [clamped, progress]);
  const style = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      style={{ height, borderRadius: radii.pill, backgroundColor: colors.track, overflow: 'hidden' }}>
      <Animated.View style={[{ height, borderRadius: radii.pill, backgroundColor: color ?? colors.primary }, style]} />
    </View>
  );
}

/** Step indicator for multi-step flows. */
export function StepProgress({ step, total }: { step: number; total: number }) {
  return <ProgressBar value={step / total} height={6} label={`Step ${step} of ${total}`} />;
}
