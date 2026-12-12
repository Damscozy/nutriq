/** Visual frame for onboarding: teal header glow, a soft orb, round back button and an orange progress bar. */
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';

export { HeaderGlow, Orb } from '@/components/ui/Decor';

export function BackButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onPress} hitSlop={8} style={({ pressed }) => [styles.back, { opacity: pressed ? 0.7 : 1 }]}>
      <Text style={{ color: '#FFFFFF', fontSize: 22, lineHeight: 26 }}>‹</Text>
    </Pressable>
  );
}

/** Segmented dots: the current step is a long lime pill, as in the design. */
export const OnboardingProgress = memo(function OnboardingProgress({ step, total }: { step: number; total: number }) {
  const { colors, radii } = useTheme();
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
          <View
            key={i}
            style={{
              width: active ? 28 : 8,
              height: 8,
              borderRadius: radii.pill,
              backgroundColor: active ? colors.primary : done ? colors.primary : colors.border,
              opacity: done ? 0.55 : 1,
            }}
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
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
});
