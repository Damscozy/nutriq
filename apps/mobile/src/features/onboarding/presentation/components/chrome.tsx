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

/** One dash per step; finished ones fill up. Takes the width it is given. */
export const OnboardingProgress = memo(function OnboardingProgress({ step, total }: { step: number; total: number }) {
  const { colors, radii } = useTheme();
  const glide = useGlide('width');
  const current = Math.min(Math.max(step, 1), total);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${current} of ${total}`}
      accessibilityValue={{ min: 0, max: 100, now: Math.round((current / total) * 100) }}
      style={{ flex: 1, flexDirection: 'row', gap: 5 }}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={{ flex: 1, height: 6, borderRadius: radii.pill, overflow: 'hidden', backgroundColor: 'rgba(42, 21, 51, 0.16)' }}>
          <Animated.View style={[glide, { height: 6, borderRadius: radii.pill, backgroundColor: colors.primary, width: i < current ? '100%' : '0%' }]} />
        </View>
      ))}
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
