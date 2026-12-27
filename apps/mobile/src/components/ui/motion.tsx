/** The app's entrances and style transitions, so everything moves at the same pace. All of it respects "reduce motion". */
import { useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cubicBezier, Keyframe, type CSSAnimationKeyframes } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useReduceMotion } from '@/hooks/useReduceMotion';
import { stickerColors, useTheme, type TypographyVariant } from '@/theme';
import { Text } from './Text';

// Entrances are style animations, not Reanimated's `entering`: a dropped `entering` leaves its first frame, an invisible
// title or button, on screen. A dropped style animation leaves the finished page.
const RISE = { from: { opacity: 0, transform: [{ translateY: 25 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } };
export const DROP = { from: { opacity: 0, transform: [{ translateY: -25 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } };
const POP = { '0%': { transform: [{ scale: 0 }] }, '55%': { transform: [{ scale: 1.1 }] }, '100%': { transform: [{ scale: 1 }] } };
const SPREAD = { from: { transform: [{ scale: 0 }] }, to: { transform: [{ scale: 1 }] } };
const SPREAD_MS = 520;
const EASE = cubicBezier(0.22, 0.61, 0.36, 1);

/** Plays keyframes once when the view mounts, then leaves it in its own style. */
export function useEntrance() {
  const reduceMotion = useReduceMotion();
  return (animationName: CSSAnimationKeyframes, ms: number, delay = 0) =>
    reduceMotion
      ? undefined
      : { animationName, animationDuration: ms, animationDelay: delay, animationTimingFunction: EASE, animationFillMode: 'backwards' as const };
}

interface Props {
  children: ReactNode;
  /** Position in a group: later items follow a moment behind. */
  order?: number;
  style?: StyleProp<ViewStyle>;
}

/** Fades and slides content up into place when it mounts. Change its `key` to play it again. */
export function Appear({ children, order = 0, style }: Props) {
  const enter = useEntrance();
  return (
    <Animated.View style={[style, enter(RISE, 320, order * 60)]}>
      {children}
    </Animated.View>
  );
}

/** Springs a picture into place when it mounts. */
export function Pop({ children, order = 0, style }: Props) {
  const enter = useEntrance();
  return (
    <Animated.View style={[style, enter(POP, 380, order * 60)]}>
      {children}
    </Animated.View>
  );
}

/** Style for an Animated.View whose given properties should ease to their new value. */
export function useGlide(...transitionProperty: ('width' | 'height' | 'opacity' | 'backgroundColor' | 'transform')[]) {
  const reduceMotion = useReduceMotion();
  return { transitionProperty, transitionDuration: reduceMotion ? 0 : 280, transitionTimingFunction: 'ease-out' as const };
}

/** A page title that arrives word by word. Screen readers get it as one heading. */
export function Title({ children, variant = 'h1', align = 'left' }: { children: string; variant?: TypographyVariant; align?: 'left' | 'center' }) {
  const enter = useEntrance();
  return (
    <View
      key={children}
      accessible
      accessibilityRole="header"
      accessibilityLabel={children}
      style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 7, justifyContent: align === 'center' ? 'center' : 'flex-start' }}>
      {children.split(' ').map((word, i) => (
        <Animated.View key={i} style={enter(RISE, 260, i * 45)}>
          <Text variant={variant}>{word}</Text>
        </Animated.View>
      ))}
    </View>
  );
}

/** A number whose changed digits roll in: from below when it grows, from above when it falls. */
export function RollingNumber({
  value,
  format = (n) => n.toLocaleString(),
  variant = 'stat',
  color,
  maxFontSizeMultiplier = 1.2,
}: {
  value: number;
  format?: (n: number) => string;
  variant?: TypographyVariant;
  color?: string;
  maxFontSizeMultiplier?: number;
}) {
  const enter = useEntrance();
  const [shown, setShown] = useState({ value, grew: true });
  if (shown.value !== value) setShown({ value, grew: value > shown.value });
  const chars = [...format(value)];
  return (
    <View accessible accessibilityLabel={format(value)} style={{ flexDirection: 'row', overflow: 'hidden' }}>
      {chars.map((ch, i) => {
        // Counted from the right, so the units keep their place when a digit is added in front.
        const place = chars.length - i;
        return (
          <Animated.View key={`${place}${ch}`} style={enter(shown.grew ? RISE : DROP, 240, Math.min(place, 5) * 25)}>
            <Text variant={variant} maxFontSizeMultiplier={maxFontSizeMultiplier} style={color ? { color } : undefined}>
              {ch}
            </Text>
          </Animated.View>
        );
      })}
    </View>
  );
}

/** Nine wedges around the middle of a 100 x 100 square. */
const RAYS = Array.from({ length: 9 }, (_, i) => {
  const point = (deg: number) => `${50 + 80 * Math.cos((deg * Math.PI) / 180)} ${50 + 80 * Math.sin((deg * Math.PI) / 180)}`;
  return `M50 50L${point(i * 40)}L${point(i * 40 + 18)}z`;
}).join('');

/** Page colour. A new colour grows out from behind the character until it fills the page. */
export function Backdrop({ color, rays }: { color: string; rays?: boolean }) {
  const { width, height } = useWindowDimensions();
  const enter = useEntrance();
  const [paint, setPaint] = useState({ under: color, over: color });
  if (paint.over !== color) setPaint({ under: paint.over, over: color });
  const r = Math.hypot(width, height);
  const circle = { position: 'absolute', left: width / 2 - r, top: height * 0.3 - r, width: r * 2, height: r * 2 } as const;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden', backgroundColor: paint.under }]}>
      <Animated.View
        key={paint.over}
        style={[circle, { borderRadius: r, backgroundColor: paint.over }, enter(SPREAD, SPREAD_MS)]}
      />
      {rays ? (
        <Svg style={StyleSheet.absoluteFill} viewBox={`${50 - (width / r) * 25} ${50 - ((height * 0.3) / r) * 50} ${(width / r) * 50} ${(height / r) * 50}`}>
          <Path d={RAYS} fill="rgba(255, 255, 255, 0.22)" />
        </Svg>
      ) : null}
    </View>
  );
}

const PAPER = [stickerColors.tomato, stickerColors.yolk, stickerColors.leaf, stickerColors.sky, stickerColors.lilac];
const PIECES = Array.from({ length: 28 }, (_, i) => ({
  // Spread by a fixed step rather than at random, so no two pieces fall together.
  left: `${(i * 37) % 100}%` as const,
  color: PAPER[i % PAPER.length],
  fall: new Keyframe({
    0: { opacity: 1, transform: [{ translateY: -30 }, { rotate: '0deg' }] },
    70: { opacity: 1, transform: [{ translateY: 420 }, { rotate: `${260 + i * 20}deg` }] },
    100: { opacity: 0, transform: [{ translateY: 600 }, { rotate: `${380 + i * 30}deg` }] },
  })
    .duration(1500 + (i % 5) * 220)
    .delay((i % 7) * 70),
}));

/** One fall of paper for a finished milestone. Never for eating more or less. Put it last, over the page. */
export function Confetti() {
  const { radii } = useTheme();
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      {PIECES.map((p, i) => (
        <Animated.View key={i} entering={p.fall} style={{ position: 'absolute', top: 0, left: p.left, width: 8, height: i % 3 ? 14 : 8, borderRadius: radii.sm / 4, backgroundColor: p.color, opacity: 0 }} />
      ))}
    </View>
  );
}
