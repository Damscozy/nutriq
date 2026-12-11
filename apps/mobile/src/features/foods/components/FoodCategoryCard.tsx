import { Pressable } from 'react-native';

import { Text } from '@/components/ui/Text';
import { MIN_TOUCH, useTheme } from '@/theme';
import type { FoodCategory } from '@/types/api';

/** A category tile for discovery grids. */
export function FoodCategoryCard({ category, onPress }: { category: FoodCategory; onPress: () => void }) {
  const { colors, spacing, radii } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${category.name}, ${category.count} ${category.count === 1 ? 'food' : 'foods'}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexBasis: '47%',
        flexGrow: 1,
        minHeight: MIN_TOUCH * 1.6,
        padding: spacing.md,
        gap: 2,
        borderRadius: radii.lg,
        backgroundColor: colors.surfaceMuted,
        opacity: pressed ? 0.8 : 1,
      })}>
      <Text variant="bodyStrong" numberOfLines={2}>
        {category.name}
      </Text>
      <Text variant="caption" tone="secondary">
        {category.count} {category.count === 1 ? 'food' : 'foods'}
      </Text>
    </Pressable>
  );
}
