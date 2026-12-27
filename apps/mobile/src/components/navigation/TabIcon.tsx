/** Tab icons drawn in parts. A tap plays each icon's own small movement once; between taps nothing moves. */
import { StyleSheet, View } from 'react-native';
import Animated, { type CSSAnimationKeyframes } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useEntrance } from '@/components/ui/motion';

interface Part {
  d: string;
  /** Filled with paper while the tab is active. Lines and dots are not. */
  solid?: boolean;
  /** The point the part turns or grows from, in the icon's 24 x 24 square. */
  from: [number, number];
  move: CSSAnimationKeyframes;
  ms: number;
  delay?: number;
}

const turn = (...deg: number[]): CSSAnimationKeyframes =>
  Object.fromEntries(deg.map((d, i) => [`${(i / (deg.length - 1)) * 100}%`, { transform: [{ rotate: `${d}deg` }] }]));
const SQUASH: CSSAnimationKeyframes = {
  '0%': { transform: [{ scaleX: 1 }, { scaleY: 1 }] },
  '25%': { transform: [{ scaleX: 1.12 }, { scaleY: 0.82 }] },
  '60%': { transform: [{ scaleX: 0.95 }, { scaleY: 1.1 }] },
  '100%': { transform: [{ scaleX: 1 }, { scaleY: 1 }] },
};
const WIDEN: CSSAnimationKeyframes = { '0%': { transform: [{ scaleX: 0.45 }] }, '60%': { transform: [{ scaleX: 1.08 }] }, '100%': { transform: [{ scaleX: 1 }] } };
const OPEN: CSSAnimationKeyframes = { '0%': { transform: [{ scaleX: 1 }] }, '45%': { transform: [{ scaleX: 0.25 }] }, '100%': { transform: [{ scaleX: 1 }] } };
const GROW: CSSAnimationKeyframes = { '0%': { transform: [{ scaleY: 0.15 }] }, '65%': { transform: [{ scaleY: 1.12 }] }, '100%': { transform: [{ scaleY: 1 }] } };
const POP: CSSAnimationKeyframes = { '0%': { transform: [{ scale: 0 }] }, '60%': { transform: [{ scale: 1.25 }] }, '100%': { transform: [{ scale: 1 }] } };
const BOUNCE: CSSAnimationKeyframes = { '0%': { transform: [{ translateY: 0 }] }, '40%': { transform: [{ translateY: -3.5 }] }, '100%': { transform: [{ translateY: 0 }] } };
const SHRUG: CSSAnimationKeyframes = { '0%': { transform: [{ translateY: 0 }] }, '40%': { transform: [{ translateY: -1.5 }] }, '100%': { transform: [{ translateY: 0 }] } };

const PARTS = {
  // The house settles and its door opens and shuts.
  home: [
    { d: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z', solid: true, from: [12, 21], move: SQUASH, ms: 420 },
    { d: 'M9.5 21v-6h5v6', from: [9.5, 21], move: OPEN, ms: 520, delay: 80 },
  ],
  // The page swings from its rings and the day is ticked.
  plan: [
    { d: 'M7 3v3M17 3v3M4 9.5h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', solid: true, from: [12, 3], move: turn(0, -9, 7, -3, 0), ms: 520 },
    { d: 'M9 14.8l2.1 2 3.9-4', from: [12, 14.8], move: POP, ms: 340, delay: 160 },
  ],
  // The bubble leans in and its dots bounce, as if typing.
  assistant: [
    { d: 'M5 4h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9.5L4.6 20a.4.4 0 0 1-.6-.3V5a1 1 0 0 1 1-1z', solid: true, from: [4, 20], move: turn(0, -8, 3, 0), ms: 380 },
    ...[8, 12, 16].map((x, i): Part => ({ d: `M${x} 10h.01`, from: [x, 10], move: BOUNCE, ms: 320, delay: 120 + i * 80 })),
  ],
  // The bars grow one after another.
  progress: [
    { d: 'M2 20.5h20', from: [12, 20], move: {}, ms: 0 },
    ...[
      { x: 4, y: 12.5 },
      { x: 10.5, y: 4 },
      { x: 17, y: 9 },
    ].map(({ x, y }, i): Part => ({ d: `M${x} 20.5V${y}h3v${20.5 - y}`, solid: true, from: [x + 1.5, 20.5], move: GROW, ms: 400, delay: i * 80 })),
  ],
  // The head nods and the shoulders lift.
  profile: [
    { d: 'M5 20.5a7 6.5 0 0 1 14 0z', solid: true, from: [12, 20], move: SHRUG, ms: 400 },
    { d: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', solid: true, from: [12, 14], move: turn(0, -16, 12, 0), ms: 460, delay: 60 },
  ],
} satisfies Record<string, Part[]>;

export type TabIconName = keyof typeof PARTS;

/** `active` puts the icon on its tab's coloured pill. Change `play` to run the movement; 0 is still. */
export function TabIcon({ name, color, active, play = 0, size = 23 }: { name: TabIconName; color: string; active?: { pill: string; paper: string }; play?: number; size?: number }) {
  const enter = useEntrance();
  const scale = size / 24;
  return (
    <View key={play} style={{ width: 52, height: 30, alignItems: 'center', justifyContent: 'center' }}>
      {active ? <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 15, backgroundColor: active.pill }, play ? enter(WIDEN, 360) : null]} /> : null}
      <View style={{ width: size, height: size }}>
        {PARTS[name].map((p: Part, i) => (
          <Animated.View
            key={i}
            style={[StyleSheet.absoluteFill, { transformOrigin: [p.from[0] * scale, p.from[1] * scale, 0] }, play && p.ms ? enter(p.move, p.ms, p.delay) : null]}>
            <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ overflow: 'visible' }}>
              <Path d={p.d} fill={p.solid && active ? active.paper : 'none'} />
            </Svg>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}
