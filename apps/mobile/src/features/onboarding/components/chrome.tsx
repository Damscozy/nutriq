/** Visual frame for onboarding: teal header glow, a soft orb, round back button and an orange progress bar. */
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { onboardingDecor as decor, useTheme } from '@/theme';

export { HeaderGlow, Orb } from '@/components/ui/Decor';

export function BackButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onPress} hitSlop={8} style={({ pressed }) => [styles.back, { opacity: pressed ? 0.7 : 1 }]}>
      <Text style={{ color: '#FFFFFF', fontSize: 22, lineHeight: 26 }}>‹</Text>
    </Pressable>
  );
}

/** Orange bar with a percentage pill, as in the design. */
export const OnboardingProgress = memo(function OnboardingProgress({ step, total }: { step: number; total: number }) {
  const { colors, radii } = useTheme();
  const pct = Math.round((Math.min(step, total) / total) * 100);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${step} of ${total}`}
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ flex: 1, height: 10, borderRadius: radii.pill, backgroundColor: colors.track, overflow: 'hidden' }}>
        <View style={{ width: `${pct}%`, height: '100%', borderRadius: radii.pill, backgroundColor: decor.progress }} />
      </View>
      <View style={{ backgroundColor: decor.progress, borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 2, minWidth: 48, alignItems: 'center' }}>
        <Text variant="label" style={{ color: decor.onProgress }}>{`${pct}%`}</Text>
      </View>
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
