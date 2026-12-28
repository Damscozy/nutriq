/**
 * NutriQ's illustration set: food and object "stickers" drawn in code. Every sticker is a list of flat shapes on a
 * 100 x 100 grid (`stickerShapes.ts`). The shapes are drawn twice, first as one thick white line (the die-cut edge), then in colour, so a
 * new sticker only needs its shapes. Always decorative: the text next to a sticker carries the meaning.
 */
import { memo } from 'react';
import { View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { stickerColors as k } from '@/theme';
import { STICKERS, type Shape, type StickerName } from './stickerShapes';

export { isStickerName, STICKERS, type Shape, type StickerName } from './stickerShapes';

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
