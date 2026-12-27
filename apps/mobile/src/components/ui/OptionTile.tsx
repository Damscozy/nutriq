import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { useResponsive } from '@/hooks/useResponsive';
import { fieldFor, useTheme } from '@/theme';
import { PressableScale } from './PressableScale';
import { isStickerName, Sticker } from './Sticker';
import { Text } from './Text';

/** Square, icon-first choice used in grids (diets, allergens). Shows + when off and ✓ when on. */
export const OptionTile = memo(function OptionTile({
  label,
  icon,
  selected,
  onPress,
  multi = true,
}: {
  label: string;
  /** A sticker name, or any short text such as an emoji. */
  icon?: string;
  selected: boolean;
  onPress: () => void;
  multi?: boolean;
}) {
  const { colors, fields, radii, spacing } = useTheme();
  // Three across is too tight for words like "Pescatarian" on small phones or with large text.
  const { tight, width } = useResponsive();
  const twoAcross = tight || width < 375;
  return (
    <PressableScale
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={multi ? { checked: selected } : { selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={[
        styles.tile,
        twoAcross && { flexBasis: '46%' },
        {
          borderRadius: radii.xl,
          padding: spacing.md,
          borderColor: selected ? colors.primary : colors.border,
          backgroundColor: selected ? colors.secondary : colors.surface,
        },
      ]}>
      {/* The disc keeps white stickers visible on the white tile. */}
      <View style={[styles.icon, { backgroundColor: fields[fieldFor(label)] }]}>{isStickerName(icon) ? <Sticker name={icon} size={46} /> : <Text style={styles.emoji}>{icon ?? '•'}</Text>}</View>
      <Text variant="label" align="center" numberOfLines={3} maxFontSizeMultiplier={1.25} style={selected ? { color: colors.onSecondary } : undefined}>
        {label}
      </Text>
      <View
        style={[styles.badge, { backgroundColor: selected ? colors.primary : colors.surfaceMuted }]}
        accessibilityElementsHidden
        importantForAccessibility="no">
        <Text style={{ color: selected ? colors.onPrimary : colors.text, fontSize: 14, lineHeight: 18 }}>{selected ? '✓' : '+'}</Text>
      </View>
    </PressableScale>
  );
});

/** Lays tiles out three to a row, two on small phones or with large text. */
export function TileGrid({ children }: { children: React.ReactNode }) {
  const { spacing } = useTheme();
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>{children}</View>;
}

const styles = StyleSheet.create({
  tile: { flexBasis: '31%', flexGrow: 1, minHeight: 124, borderWidth: 2, alignItems: 'center', justifyContent: 'center', gap: 6 },
  icon: { width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 30, lineHeight: 36 },
  badge: { position: 'absolute', top: 8, right: 8, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
