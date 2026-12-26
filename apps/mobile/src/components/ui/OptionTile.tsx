import { memo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { useTheme } from '@/theme';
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
  const { colors, radii, spacing } = useTheme();
  // Three across is too tight for words like "Pescatarian" on the smallest phones.
  const narrow = useWindowDimensions().width < 360;
  return (
    <PressableScale
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={multi ? { checked: selected } : { selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={[
        styles.tile,
        narrow && { flexBasis: '46%' },
        {
          borderRadius: radii.xl,
          padding: spacing.md,
          borderColor: selected ? colors.primary : colors.surface,
          backgroundColor: selected ? colors.secondary : colors.surface,
        },
      ]}>
      <View style={styles.icon}>{isStickerName(icon) ? <Sticker name={icon} size={52} /> : <Text style={styles.emoji}>{icon ?? '•'}</Text>}</View>
      <Text variant="label" align="center" numberOfLines={2} style={selected ? { color: colors.onSecondary } : undefined}>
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

/** Lays tiles out three to a row, two on the smallest phones. */
export function TileGrid({ children }: { children: React.ReactNode }) {
  const { spacing } = useTheme();
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>{children}</View>;
}

const styles = StyleSheet.create({
  tile: { flexBasis: '31%', flexGrow: 1, minHeight: 124, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center', gap: 6 },
  icon: { height: 54, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 30, lineHeight: 36 },
  badge: { position: 'absolute', top: 8, right: 8, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
