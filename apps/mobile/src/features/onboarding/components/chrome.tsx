/** Visual frame for onboarding: round back button and the step dots. */
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useGlide } from '@/components/ui/motion';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';

export function BackButton({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onPress} hitSlop={8} style={({ pressed }) => [styles.back, { backgroundColor: colors.surface, opacity: pressed ? 0.7 : 1 }]}>
      <Text style={{ color: colors.text, fontSize: 22, lineHeight: 26 }}>‹</Text>
    </Pressable>
  );
}

/** Segmented dots: the current step is a long pill. */
export const OnboardingProgress = memo(function OnboardingProgress({ step, total }: { step: number; total: number }) {
  const { colors, radii } = useTheme();
  const glide = useGlide('width', 'opacity', 'backgroundColor');
  const current = Math.min(Math.max(step, 1), total);
  const pct = Math.round((current / total) * 100);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${current} of ${total}`}
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
      {Array.from({ length: total }, (_, i) => {
        const active = i + 1 === current;
        const done = i + 1 < current;
        return (
          <Animated.View
            key={i}
            style={[glide, {
              width: active ? 28 : 8,
              height: 8,
              borderRadius: radii.pill,
              backgroundColor: active ? colors.primary : done ? colors.primary : colors.surface,
              opacity: done ? 0.55 : 1,
            }]}
          />
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
