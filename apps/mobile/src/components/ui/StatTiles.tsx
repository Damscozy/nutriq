import { View } from 'react-native';

import { PressableScale } from './PressableScale';
import { Text } from './Text';
import { Sticker, type StickerName } from './Sticker';
import { readableOn, useTheme } from '@/theme';

/** A row of coloured tiles: facts, or shortcuts when they have `onPress`. */
export function StatTiles({ tiles }: { tiles: { icon: StickerName; label: string; color: string; onPress?: () => void; hint?: string }[] }) {
  const { radii, spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm }}>
      {tiles.map((t) => {
        const style = { flex: 1, minHeight: 108, borderRadius: radii.xl, backgroundColor: t.color, alignItems: 'center' as const, justifyContent: 'center' as const, gap: spacing.xs, padding: spacing.sm };
        const body = (
          <>
            <Sticker name={t.icon} size={48} />
            <Text variant="label" align="center" style={{ color: readableOn(t.color) }}>
              {t.label}
            </Text>
          </>
        );
        return t.onPress ? (
          <PressableScale
            key={t.label}
            accessibilityRole="button"
            accessibilityLabel={t.label}
            accessibilityHint={t.hint}
            onPress={t.onPress}
            style={style}>
            {body}
          </PressableScale>
        ) : (
          <View key={t.label} accessibilityLabel={t.label} style={style}>
            {body}
          </View>
        );
      })}
    </View>
  );
}
