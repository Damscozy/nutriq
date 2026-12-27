/**
 * NutriQ's illustration set: food and object "stickers" drawn in code. Every sticker is a list of flat shapes on a
 * 100 x 100 grid. The shapes are drawn twice, first as one thick white line (the die-cut edge), then in colour, so a
 * new sticker only needs its shapes. Always decorative: the text next to a sticker carries the meaning.
 */
import { memo } from 'react';
import { View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { stickerColors as k } from '@/theme';

export interface Shape {
  d: string;
  /** Fill colour. */
  f?: string;
  /** Stroke colour and width, for line work. */
  s?: string;
  w?: number;
}

const circle = (x: number, y: number, r: number) => ellipse(x, y, r, r);
const ellipse = (x: number, y: number, rx: number, ry: number) => `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0z`;
const box = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;

const BOWL = 'M12 50h76c0 22-14 36-30 36H42C26 86 12 72 12 50z';
const DROP = 'M50 10c14 20 26 32 26 48a26 26 0 0 1-52 0c0-16 12-28 26-48z';
export const PEPPER_PATH = 'M50 26c10-9 32-5 35 14 2 12-5 19-7 28-3 14-13 22-28 22s-25-8-28-22c-2-9-9-16-7-28 3-19 25-23 35-14z';
const STALK = 'M46 27c-1-8-4-12-9-15 8-2 15 2 17 14z';
const LEAF = 'M20 80C10 44 34 16 82 16c4 46-20 74-62 64z';

/** Activity levels: a rising set of bars with the first `n` filled. */
const bars = (n: number): Shape[] => [0, 1, 2, 3, 4].map((i) => ({ d: box(10 + i * 17, 70 - i * 13, 12, 18 + i * 13, 5), f: i < n ? k.leaf : k.mist }));

export const STICKERS = {
  /** Mascot: a scotch bonnet (ata rodo). Its face is drawn by Mascot. */
  pepper: [{ d: PEPPER_PATH, f: k.tomato }, { d: 'M27 38c2-7 8-9 13-8', s: k.blush, w: 5 }, { d: STALK, f: k.leaf }, { d: 'M34 27c6-6 26-6 32 0-5 6-10 3-16 8-6-5-11-2-16-8z', f: k.leaf }],
  egg: [{ d: 'M50 14c20-2 26 14 32 26s4 30-12 38-26 4-38 6S10 72 14 56s4-20 12-28 12-13 24-14z', f: k.cream }, { d: circle(49, 51, 18), f: k.yolk }, { d: 'M39 48c2-5 5-7 9-7', s: k.white, w: 4 }],
  rice: [{ d: 'M20 50c0-16 12-28 30-28s30 12 30 28z', f: k.orange }, { d: 'M34 40l5-3M48 32l5 2M60 42l5-3M46 44l5 2', s: k.cream, w: 4 }, { d: 'M60 24c8-8 18-6 20-2-4 8-12 10-20 2z', f: k.leaf }, { d: BOWL, f: k.sky }, { d: 'M22 62h56', s: k.white, w: 5 }],
  pot: [{ d: 'M22 40c2-14 14-20 28-20s26 6 28 20z', f: k.leaf }, { d: circle(40, 32, 5), f: k.tomato }, { d: circle(58, 30, 5), f: k.yolk }, { d: 'M8 50h12M80 50h12', s: k.ink, w: 8 }, { d: 'M16 40h68v26c0 12-8 20-20 20H36c-12 0-20-8-20-20z', f: k.ink }, { d: 'M28 52v12', s: k.lilac, w: 5 }],
  plate: [{ d: circle(50, 52, 32), f: k.sky }, { d: circle(50, 52, 21), f: k.cream }, { d: 'M42 58c-4-16 6-22 20-22 2 16-6 26-20 22z', f: k.leaf }, { d: circle(41, 46, 6), f: k.tomato }],
  apple: [{ d: 'M50 34c10-8 34-6 34 18 0 20-14 36-24 36-4 0-6-2-10-2s-6 2-10 2c-10 0-24-16-24-36 0-24 24-26 34-18z', f: k.tomato }, { d: 'M50 34c0-8 2-14 6-18', s: k.brown, w: 5 }, { d: 'M56 24c4-10 14-12 20-10-2 10-10 14-20 10z', f: k.leaf }, { d: 'M26 52c0-6 4-9 8-10', s: k.blush, w: 5 }],
  peanut: [{ d: 'M66 12c16 0 24 16 16 30-6 10-14 10-18 20-4 14-14 26-30 24S12 66 20 52c6-10 14-8 18-18 6-14 14-22 28-22z', f: k.tan }, { d: 'M62 24l6 6M70 38l-6-4M30 60l6 6M42 70l-6 4', s: k.brown, w: 4 }],
  carrot: [{ d: 'M66 34C54 22 40 28 34 42L14 82c-2 4 2 8 6 6l40-20c14-6 18-22 6-34z', f: k.orange }, { d: 'M42 48l8 6M32 64l8 6', s: k.brown, w: 4 }, { d: 'M62 38c-4-14 2-24 10-26 2 8 0 14-2 18 6-4 14-4 18 0-4 8-14 12-26 8z', f: k.leaf }],
  leaf: [{ d: LEAF, f: k.leaf }, { d: 'M18 86c10-22 26-40 46-52', s: k.cream, w: 5 }],
  fish: [{ d: 'M64 50l24-20c4 14 4 26 0 40z', f: k.lilac }, { d: 'M8 52c10-20 26-26 40-24 12 2 20 12 26 22-8 14-18 24-32 24S14 66 8 52z', f: k.sky }, { d: circle(28, 46, 4), f: k.ink }, { d: 'M46 38c6 8 6 18 0 26', s: k.white, w: 4 }],
  shrimp: [{ d: 'M74 24C46 14 18 32 18 58c0 18 14 30 32 30 8 0 12-6 10-12-10 2-18-4-18-14 0-12 14-20 34-18 8-2 8-16-2-20z', f: k.coral }, { d: 'M58 24l-2 20M36 32l8 14M22 52l18 6M26 74l16-6', s: k.cream, w: 4 }, { d: circle(70, 32, 3.5), f: k.ink }],
  milk: [{ d: 'M28 36l8-18h28l8 18v46c0 4-3 6-6 6H34c-3 0-6-2-6-6z', f: k.white }, { d: 'M28 36l8-18h28l8 18z', f: k.sky }, { d: 'M28 52c10-6 16 6 24 2s12-6 20-2v18H28z', f: k.sky }, { d: 'M28 36h44', s: k.ink, w: 4 }],
  water: [{ d: DROP, f: k.sky }, { d: 'M36 60c0 8 5 13 12 14', s: k.white, w: 5 }],
  glass: [{ d: 'M22 18h56l-7 64c0 4-3 6-7 6H36c-4 0-7-2-7-6z', f: k.white }, { d: 'M26 44c10-6 16 6 24 2s14-6 24-2l-5 36c0 3-2 5-5 5H37c-3 0-5-2-5-5z', f: k.sky }, { d: 'M66 8L56 34', s: k.tomato, w: 6 }],
  wheat: [{ d: 'M50 90V34', s: k.brown, w: 5 }, { d: 'M50 34c-8-8-8-16 0-24 8 8 8 16 0 24zM48 52c-12 0-18-6-18-16 12 0 18 6 18 16zM52 52c12 0 18-6 18-16-12 0-18 6-18 16zM48 72c-12 0-18-6-18-16 12 0 18 6 18 16zM52 72c12 0 18-6 18-16-12 0-18 6-18 16z', f: k.yolk }],
  nut: [{ d: 'M18 46c2 26 16 40 32 42 16-2 30-16 32-42z', f: k.brown }, { d: 'M14 46c0-18 16-28 36-28s36 10 36 28c-10 6-62 6-72 0z', f: k.tan }, { d: 'M50 18v-8', s: k.brown, w: 6 }],
  beans: [{ d: 'M14 70C10 44 40 12 78 14c12 2 12 14 4 20C60 44 50 62 34 78c-8 6-18 4-20-8z', f: k.leaf }, { d: circle(30, 64, 8), f: k.lime }, { d: circle(46, 45, 8), f: k.lime }, { d: circle(65, 29, 7), f: k.lime }],
  salt: [{ d: 'M30 36h40l6 44c0 5-3 8-8 8H32c-5 0-8-3-8-8z', f: k.white }, { d: 'M27 58h46l3 22c0 5-3 8-8 8H32c-5 0-8-3-8-8z', f: k.lilac }, { d: 'M30 36c0-14 8-22 20-22s20 8 20 22z', f: k.ink }, { d: 'M42 26h1M50 23h1M58 26h1', s: k.white, w: 4 }],
  moon: [{ d: 'M60 12C36 12 16 30 16 52s18 38 40 36c14-2 24-10 28-20-28 6-46-24-24-56z', f: k.yolk }, { d: 'M76 22l3 8 8 1-6 6 2 8-7-4-7 4 1-8-6-6 9-1z', f: k.lilac }],
  meat: [{ d: 'M52 58L24 84', s: k.cream, w: 11 }, { d: circle(20, 78, 6), f: k.cream }, { d: circle(28, 87, 6), f: k.cream }, { d: 'M44 24c14-14 36-12 42 2s0 34-14 42-30 4-34-6-4-28 6-38z', f: k.brown }, { d: 'M56 30c5-4 11-4 15-2', s: k.tan, w: 5 }],
  yam: [{ d: 'M22 32c12-16 36-20 52-8s16 38 2 52-42 14-54 0-12-30 0-44z', f: k.brown }, { d: ellipse(56, 52, 22, 25), f: k.cream }, { d: 'M50 44l3 3M62 52l3 3M52 62l3 3', s: k.tan, w: 4 }],
  plantain: [{ d: 'M22 14c4-4 10-2 12 4 4 26 20 42 46 48 8 2 8 10 2 14-34 14-74-14-60-66z', f: k.yolk }, { d: 'M34 42c6 18 20 30 36 34', s: k.orange, w: 5 }, { d: 'M22 14c3-3 8-3 11 0l1 8-12 1z', f: k.brown }],
  avocado: [{ d: 'M50 10c12 0 16 12 20 26 4 12 12 18 12 30 0 14-14 24-32 24S18 80 18 66c0-12 8-18 12-30 4-14 8-26 20-26z', f: k.leaf }, { d: 'M50 22c7 0 9 9 12 19 3 10 9 15 9 25 0 9-9 15-21 15s-21-6-21-15c0-10 6-15 9-25 3-10 5-19 12-19z', f: k.lime }, { d: circle(50, 62, 12), f: k.brown }],
  flame: [{ d: 'M52 8c4 18 28 26 28 52 0 18-14 30-30 30S20 78 20 60c0-14 8-20 12-30 4 4 6 8 8 12 8-10 12-20 12-34z', f: k.tomato }, { d: 'M50 48c4 10 14 12 14 24 0 8-6 14-14 14s-14-6-14-14c0-10 10-14 14-24z', f: k.yolk }],
  scale: [{ d: box(14, 20, 72, 66, 16), f: k.lilac }, { d: 'M28 50c0-14 10-20 22-20s22 6 22 20z', f: k.cream }, { d: 'M50 48l8-11', s: k.tomato, w: 5 }],
  muscle: [{ d: 'M8 50h84', s: k.ink, w: 8 }, { d: box(16, 28, 14, 44, 6), f: k.tomato }, { d: box(70, 28, 14, 44, 6), f: k.tomato }, { d: box(30, 34, 8, 32, 4), f: k.yolk }, { d: box(62, 34, 8, 32, 4), f: k.yolk }],
  target: [{ d: circle(48, 54, 34), f: k.tomato }, { d: circle(48, 54, 23), f: k.white }, { d: circle(48, 54, 12), f: k.tomato }, { d: 'M48 54l30-32', s: k.ink, w: 5 }, { d: 'M74 12l2 12 12 2-8 8-12-2-2-12z', f: k.yolk }],
  chat: [{ d: 'M14 26c0-8 6-12 12-12h48c8 0 12 6 12 12v32c0 8-6 12-12 12H46L26 88V70c-8 0-12-6-12-12z', f: k.lilac }, { d: circle(34, 42, 5), f: k.ink }, { d: circle(50, 42, 5), f: k.ink }, { d: circle(66, 42, 5), f: k.ink }],
  check: [{ d: 'M50 8l12 9 15 0 5 14 11 10-5 14 1 15-14 5-10 11-15-3-15 3-10-11-14-5 1-15-5-14 11-10 5-14 15 0z', f: k.leaf }, { d: 'M33 48l13 13 22-25', s: k.white, w: 9 }],
  alert: [{ d: 'M42 16c4-7 12-7 16 0l30 56c4 7 0 14-8 14H20c-8 0-12-7-8-14z', f: k.yolk }, { d: 'M50 38v18M50 70v1', s: k.ink, w: 8 }],
  search: [{ d: 'M62 62l22 22', s: k.ink, w: 12 }, { d: circle(42, 42, 28), f: k.tomato }, { d: circle(42, 42, 18), f: k.cream }, { d: 'M32 42c0-6 4-10 10-10', s: k.sky, w: 5 }],
  calendar: [{ d: box(14, 20, 72, 68, 12), f: k.white }, { d: 'M14 40v-8c0-7 5-12 12-12h48c7 0 12 5 12 12v8z', f: k.tomato }, { d: 'M34 12v14M66 12v14', s: k.ink, w: 7 }, { d: circle(34, 56, 6), f: k.leaf }, { d: circle(54, 56, 6), f: k.yolk }, { d: circle(34, 74, 6), f: k.sky }, { d: circle(54, 74, 6), f: k.lilac }],
  star: [{ d: 'M50 10l11 25 27 3-20 18 6 27-24-14-24 14 6-27-20-18 27-3z', f: k.yolk }, { d: 'M36 44c2-4 5-6 8-7', s: k.white, w: 5 }],
  heart: [{ d: 'M50 86C24 68 12 54 12 38c0-22 28-28 38-10 10-18 38-12 38 10 0 16-12 30-38 48z', f: k.tomato }, { d: 'M26 40c0-6 4-10 8-10', s: k.blush, w: 5 }],
  clock: [{ d: circle(50, 50, 38), f: k.lilac }, { d: circle(50, 50, 28), f: k.cream }, { d: 'M50 34v17l11 7', s: k.ink, w: 6 }],
  chart: [{ d: box(14, 52, 18, 36, 6), f: k.yolk }, { d: box(41, 32, 18, 56, 6), f: k.tomato }, { d: box(68, 14, 18, 74, 6), f: k.leaf }],
  person: [{ d: 'M14 88c0-20 14-32 36-32s36 12 36 32z', f: k.sky }, { d: circle(50, 34, 21), f: k.brown }, { d: 'M28 32c0-16 10-22 22-22s22 6 22 22c-10-2-14-8-16-10-6 8-16 10-28 10z', f: k.ink }],
  wallet: [{ d: box(10, 26, 80, 58, 12), f: k.leaf }, { d: 'M20 26l46-14c4 0 8 4 8 14z', f: k.lime }, { d: box(62, 46, 28, 20, 8), f: k.yolk }, { d: 'M73 56h1', s: k.ink, w: 6 }],
  pencil: [{ d: 'M22 62l44-44 16 16-44 44-22 6z', f: k.yolk }, { d: 'M66 18l5-5c3-3 7-3 10 0l6 6c3 3 3 7 0 10l-5 5z', f: k.tomato }, { d: 'M22 62l16 16-22 6z', f: k.cream }],
  house: [{ d: 'M20 44h60v36c0 5-3 8-8 8H28c-5 0-8-3-8-8z', f: k.cream }, { d: box(41, 58, 18, 30, 4), f: k.sky }, { d: 'M45 12c3-3 7-3 10 0l35 31c5 4 2 11-4 11H14c-6 0-9-7-4-11z', f: k.tomato }, { d: 'M30 40l13-12', s: k.blush, w: 5 }],
  lock: [{ d: 'M30 46V34c0-28 40-28 40 0v12', s: k.ink, w: 9 }, { d: box(18, 44, 64, 46, 14), f: k.yolk }, { d: circle(50, 63, 6), f: k.ink }, { d: 'M50 66v9', s: k.ink, w: 6 }],
  bell: [{ d: 'M50 12v8', s: k.ink, w: 7 }, { d: circle(50, 82, 9), f: k.ink }, { d: 'M50 18c20 0 26 14 26 30 0 14 4 18 10 24 2 3 0 6-4 6H18c-4 0-6-3-4-6 6-6 10-10 10-24 0-16 6-30 26-30z', f: k.yolk }, { d: 'M36 44c0-6 3-10 8-12', s: k.white, w: 5 }],
  globe: [{ d: circle(50, 50, 38), f: k.sky }, { d: 'M34 18c10 2 14 10 8 18s-16 6-20 16c-4 2-8 0-10-2 0-14 8-26 22-32zM58 46c10-6 22-4 29 2-1 14-8 26-20 33-8-4-4-12-8-18s-8-12-1-17z', f: k.leaf }],
  phone: [{ d: box(26, 8, 48, 84, 12), f: k.ink }, { d: box(32, 18, 36, 60, 5), f: k.lime }, { d: 'M50 32v26M39 49l11 11 11-11', s: k.leaf, w: 7 }],
  active1: bars(1),
  active2: bars(2),
  active3: bars(3),
  active4: bars(4),
  active5: bars(5),
} satisfies Record<string, Shape[]>;

export type StickerName = keyof typeof STICKERS;

export function isStickerName(name: string | undefined): name is StickerName {
  return !!name && name in STICKERS;
}

/** The shapes only, for composing several stickers into one drawing. `edge` is the white die-cut line. */
export function StickerShapes({ shapes, edge = true }: { shapes: Shape[]; edge?: boolean }) {
  return (
    <>
      {edge ? (
        <G>
          {shapes.map((p, i) => (
            <Path key={i} d={p.d} fill={p.f ? k.white : 'none'} stroke={k.white} strokeWidth={(p.w ?? 0) + 10} strokeLinejoin="round" strokeLinecap="round" />
          ))}
        </G>
      ) : null}
      <G>
        {shapes.map((p, i) => (
          <Path key={i} d={p.d} fill={p.f ?? 'none'} stroke={p.s} strokeWidth={p.w} strokeLinejoin="round" strokeLinecap="round" />
        ))}
      </G>
    </>
  );
}

export const Sticker = memo(function Sticker({ name, size = 48, tilt = 0 }: { name: StickerName; size?: number; tilt?: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, transform: [{ rotate: `${tilt}deg` }] }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <StickerShapes shapes={STICKERS[name]} />
      </Svg>
    </View>
  );
});
