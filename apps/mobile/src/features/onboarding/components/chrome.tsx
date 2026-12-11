/** Visual frame for onboarding: teal header glow, a soft orb, round back button and an orange progress bar. */
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Text } from '@/components/ui/Text';
import { onboardingDecor as decor, useTheme } from '@/theme';

/** Absolute-positioned gradient behind the top of the screen. Purely decorative. */
export const HeaderGlow = memo(function HeaderGlow({ height = 380 }: { height?: number }) {
  const { colors } = useTheme();
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={decor.headerTop} stopOpacity="1" />
            <Stop offset="0.45" stopColor={decor.headerMid} stopOpacity="0.75" />
            <Stop offset="1" stopColor={colors.background} stopOpacity="1" />
          </LinearGradient>
          <RadialGradient id="light" cx="80%" cy="10%" rx="60%" ry="45%">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.22" />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#fade)" />
        <Ellipse cx="80%" cy="10%" rx="60%" ry="45%" fill="url(#light)" />
      </Svg>
    </View>
  );
});

/** Small glossy sphere above each question. */
export const Orb = memo(function Orb({ size = 72 }: { size?: number }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, alignSelf: 'center' }}>
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id="orb" cx="38%" cy="32%" r="70%">
            <Stop offset="0" stopColor={decor.orbLight} />
            <Stop offset="0.55" stopColor={decor.orbMid} />
            <Stop offset="1" stopColor={decor.orbDark} />
          </RadialGradient>
          <RadialGradient id="shine" cx="35%" cy="28%" r="30%">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.85" />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2 - 1} fill="url(#orb)" />
        <Circle cx={size / 2} cy={size / 2} r={size / 2 - 1} fill="url(#shine)" />
      </Svg>
    </View>
  );
});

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
