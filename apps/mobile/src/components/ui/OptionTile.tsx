import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';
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
  icon?: string;
  selected: boolean;
  onPress: () => void;
  multi?: boolean;
}) {
  const { colors, radii, spacing, elevation } = useTheme();
  return (
    <Pressable
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={multi ? { checked: selected } : { selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        elevation.card,
        {
          borderRadius: radii.xl,
          padding: spacing.md,
          borderColor: selected ? colors.primary : colors.border,
          backgroundColor: selected ? colors.primary : colors.surface,
          opacity: pressed ? 0.9 : 1,
        },
      ]}>
      <Text style={styles.icon} accessibilityElementsHidden importantForAccessibility="no">
        {icon ?? '•'}
      </Text>
      <Text variant="label" align="center" numberOfLines={2} style={selected ? { color: colors.onPrimary } : undefined}>
        {label}
      </Text>
      <View
        style={[styles.badge, { backgroundColor: selected ? colors.onPrimary : colors.surfaceMuted }]}
        accessibilityElementsHidden
        importantForAccessibility="no">
        <Text style={{ color: selected ? colors.primary : colors.text, fontSize: 14, lineHeight: 18 }}>{selected ? '✓' : '+'}</Text>
      </View>
    </Pressable>
  );
});

/** Lays tiles out three to a row (two on narrow phones is handled by flexWrap). */
export function TileGrid({ children }: { children: React.ReactNode }) {
  const { spacing } = useTheme();
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>{children}</View>;
}

const styles = StyleSheet.create({
  tile: { flexBasis: '31%', flexGrow: 1, minHeight: 104, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', gap: 6 },
  icon: { fontSize: 30, lineHeight: 36 },
  badge: { position: 'absolute', top: 8, right: 8, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
