/** Rodo on stage: a soft circle behind, props either side and, when it has something to say, a speech bubble. */
import { View } from 'react-native';

import { useTheme } from '@/theme';
import { Mascot, type Mood } from './Mascot';
import { Pop } from './motion';
import { Sticker, type StickerName } from './Sticker';
import { Text } from './Text';

/** Its words are only company: anything a person needs to know belongs in the page text, so screen readers skip it. */
function Bubble({ children }: { children: string }) {
  const { colors, radii, spacing } = useTheme();
  return (
    <Pop key={children} style={{ alignItems: 'center' }}>
      <View style={{ backgroundColor: colors.text, borderRadius: radii.md, paddingHorizontal: spacing.md, paddingVertical: 6 }}>
        <Text variant="label" maxFontSizeMultiplier={1.2} style={{ color: colors.surface }}>
          {children}
        </Text>
      </View>
      <View style={{ width: 12, height: 12, marginTop: -8, borderRadius: 2, backgroundColor: colors.text, transform: [{ rotate: '45deg' }] }} />
    </Pop>
  );
}

export function Scene({
  says,
  left,
  right,
  size = 124,
  mood,
  reactTo,
}: {
  says?: string;
  left?: StickerName;
  right?: StickerName;
  size?: number;
  mood?: Mood;
  reactTo?: string | number;
}) {
  const halo = size * 1.7;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ alignItems: 'center', justifyContent: 'flex-end', height: size + 44, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', bottom: -halo * 0.3, width: halo, height: halo, borderRadius: halo, backgroundColor: 'rgba(255, 255, 255, 0.32)' }} />
      {says ? <View style={{ position: 'absolute', top: 0 }}><Bubble>{says}</Bubble></View> : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        {left ? (
          <Pop key={left} order={2} style={{ marginRight: -8 }}>
            <Sticker name={left} size={size * 0.5} tilt={-10} />
          </Pop>
        ) : null}
        {/* Its feet touch the edge of the sheet below. */}
        <View style={{ marginBottom: -size * 0.07 }}>
          <Mascot size={size} mood={mood} reactTo={reactTo} />
        </View>
        {right ? (
          <Pop key={right} order={3} style={{ marginLeft: -8 }}>
            <Sticker name={right} size={size * 0.56} tilt={8} />
          </Pop>
        ) : null}
      </View>
    </View>
  );
}
