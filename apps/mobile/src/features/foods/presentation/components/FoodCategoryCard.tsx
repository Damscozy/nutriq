import { View } from 'react-native';

import { PressableScale } from '@/components/ui/PressableScale';
import { Sticker, type StickerName } from '@/components/ui/Sticker';
import { Text } from '@/components/ui/Text';
import { useResponsive } from '@/hooks/useResponsive';
import { fieldFor, MIN_TOUCH, useTheme } from '@/theme';
import type { FoodCategory } from '@/types/api';

const CATEGORY_STICKERS: Record<string, StickerName> = {
  beverages: 'glass',
  breakfast: 'egg',
  dairy: 'milk',
  desserts: 'star',
  eggs: 'egg',
  fish_seafood: 'fish',
  fruits: 'apple',
  legumes: 'beans',
  meat_poultry: 'meat',
  nuts_seeds: 'peanut',
  oils_fats: 'avocado',
  prepared_meals: 'plate',
  rice_grains: 'rice',
  snacks: 'plantain',
  soups_stews: 'pot',
  tubers: 'yam',
  vegetables: 'carrot',
};

/** A category tile for discovery grids. */
export function FoodCategoryCard({ category, onPress }: { category: FoodCategory; onPress: () => void }) {
  const { fields, spacing, radii } = useTheme();
  const { tight, fontScale } = useResponsive();
  // With large text, one tile per row, so words like "Vegetables" stay whole.
  const single = tight && fontScale > 1.2;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${category.name}, ${category.count} ${category.count === 1 ? 'food' : 'foods'}`}
      onPress={onPress}
      style={{
        flexBasis: single ? '100%' : '47%',
        flexGrow: 1,
        minHeight: MIN_TOUCH * 1.6,
        padding: spacing.md,
        gap: 2,
        borderRadius: radii.xl,
        backgroundColor: fields[fieldFor(category.slug)],
      }}>
      <View style={{ alignSelf: 'flex-end' }}>
        <Sticker name={CATEGORY_STICKERS[category.slug] ?? 'plate'} size={60} tilt={6} />
      </View>
      <Text variant="bodyStrong" numberOfLines={3}>
        {category.name}
      </Text>
      <Text variant="caption" tone="secondary">
        {category.count} {category.count === 1 ? 'food' : 'foods'}
      </Text>
    </PressableScale>
  );
}
