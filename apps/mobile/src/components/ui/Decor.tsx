/** Decorative pieces shared by onboarding and the rest of the app: header glow and glossy orb. */
import { memo, useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { headerWash, onboardingDecor as decor, useTheme } from '@/theme';

/** Gradient ids must be unique per document: on the web, a hidden screen's gradient with the same id would win. */
function useSvgId(name: string): string {
  return `${name}${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
}

/** Absolute-positioned gradient behind the top of the screen. Purely decorative. */
export const HeaderGlow = memo(function HeaderGlow({ height = 380, variant = 'brand' }: { height?: number; variant?: 'brand' | 'soft' }) {
  const { colors, scheme } = useTheme();
  // "brand" is the deep teal used behind white text (onboarding); "soft" is a light wash that keeps dark text readable.
  const wash = headerWash[scheme];
  const top = variant === 'brand' ? decor.headerTop : wash.top;
  const mid = variant === 'brand' ? decor.headerMid : wash.mid;
  const fade = useSvgId('fade');
  const light = useSvgId('light');
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={top} stopOpacity="1" />
            <Stop offset="0.45" stopColor={mid} stopOpacity={variant === 'brand' ? 0.75 : 0.9} />
            <Stop offset="1" stopColor={colors.background} stopOpacity="1" />
          </LinearGradient>
          <RadialGradient id={light} cx="80%" cy="10%" rx="60%" ry="45%">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.22" />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${fade})`} />
        <Ellipse cx="80%" cy="10%" rx="60%" ry="45%" fill={`url(#${light})`} />
      </Svg>
    </View>
  );
});

/** Small glossy sphere above each question. */
export const Orb = memo(function Orb({ size = 72 }: { size?: number }) {
  const orb = useSvgId('orb');
  const shine = useSvgId('shine');
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, alignSelf: 'center' }}>
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={orb} cx="38%" cy="32%" r="70%">
            <Stop offset="0" stopColor={decor.orbLight} />
            <Stop offset="0.55" stopColor={decor.orbMid} />
            <Stop offset="1" stopColor={decor.orbDark} />
          </RadialGradient>
          <RadialGradient id={shine} cx="35%" cy="28%" r="30%">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.85" />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2 - 1} fill={`url(#${orb})`} />
        <Circle cx={size / 2} cy={size / 2} r={size / 2 - 1} fill={`url(#${shine})`} />
      </Svg>
    </View>
  );
});

