/** Tab icons: stickers that move in parts. A tap plays each icon's own small movement once; between taps nothing moves. */
import { StyleSheet, View } from 'react-native';
import Animated, { type CSSAnimationKeyframes } from 'react-native-reanimated';
import Svg from 'react-native-svg';

import { useEntrance } from '@/components/ui/motion';
import { STICKERS, StickerShapes, type Shape } from '@/components/ui/Sticker';
import { stickerColors } from '@/theme';

interface Part {
  shapes: Shape[];
  /** Drawn on top of another part, so without a white edge of its own. */
  inner?: boolean;
  /** The point the part turns or grows from, in the sticker's 100 x 100 square. */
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

const { house, chat, chart, person } = STICKERS;
// A white page would vanish on the white bar.
const calendar: Shape[] = STICKERS.calendar.map((s, i) => (i ? s : { ...s, f: stickerColors.cream }));

const PARTS = {
  // The house settles and its door opens and shuts.
  home: [
    { shapes: [house[0]!, ...house.slice(2)], from: [50, 88], move: SQUASH, ms: 420 },
    { shapes: [house[1]!], inner: true, from: [41, 88], move: OPEN, ms: 520, delay: 80 },
  ],
  // The page swings from its rings and the days pop in.
  plan: [
    { shapes: calendar.slice(0, 3), from: [50, 12], move: turn(0, -9, 7, -3, 0), ms: 520 },
    { shapes: calendar.slice(3), inner: true, from: [44, 65], move: POP, ms: 340, delay: 160 },
  ],
  // The bubble leans in and its dots bounce, as if typing.
  assistant: [
    { shapes: chat.slice(0, 1), from: [26, 88], move: turn(0, -8, 3, 0), ms: 380 },
    ...chat.slice(1).map((dot, i): Part => ({ shapes: [dot], inner: true, from: [50, 42], move: BOUNCE, ms: 320, delay: 120 + i * 80 })),
  ],
  // The bars grow one after another.
  progress: chart.map((bar, i): Part => ({ shapes: [bar], from: [50, 88], move: GROW, ms: 400, delay: i * 80 })),
  // The head nods and the shoulders lift.
  profile: [
    { shapes: person.slice(0, 1), from: [50, 88], move: SHRUG, ms: 400 },
    { shapes: person.slice(1), from: [50, 55], move: turn(0, -16, 12, 0), ms: 460, delay: 60 },
  ],
} satisfies Record<string, Part[]>;

export type TabIconName = keyof typeof PARTS;

/** `pill` is the active tab's colour, behind the icon. Change `play` to run the movement; 0 is still. */
export function TabIcon({ name, pill, play = 0, size = 28 }: { name: TabIconName; pill?: string; play?: number; size?: number }) {
  const enter = useEntrance();
  const scale = size / 100;
  return (
    <View key={play} style={{ width: 54, height: 32, alignItems: 'center', justifyContent: 'center' }}>
      {pill ? <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 16, backgroundColor: pill }, play ? enter(WIDEN, 360) : null]} /> : null}
      <View style={{ width: size, height: size }}>
        {PARTS[name].map((p: Part, i) => (
          <Animated.View key={i} style={[StyleSheet.absoluteFill, { transformOrigin: [p.from[0] * scale, p.from[1] * scale, 0] }, play ? enter(p.move, p.ms, p.delay) : null]}>
            <Svg width={size} height={size} viewBox="0 0 100 100" style={{ overflow: 'visible' }}>
              <StickerShapes shapes={p.shapes} edge={!p.inner} />
            </Svg>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}
