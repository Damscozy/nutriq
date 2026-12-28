import { memo } from 'react';
import { Pressable, View } from 'react-native';

import { Pill } from '@/components/ui/Pill';
import { Text } from '@/components/ui/Text';
import { useResponsive } from '@/hooks/useResponsive';
import { MIN_TOUCH, useTheme } from '@/theme';
import type { Food } from '@/types/api';
import { EligibilityBadge, ELIGIBILITY_LABELS } from './EligibilityBadge';
import { FoodImage } from './FoodImage';

function listBadge(f: Food): { label: string; tone: 'success' | 'warning' | 'neutral' } | null {
  if (!f.has_nutrition) return { label: 'No nutrition data yet', tone: 'neutral' };
  switch (f.source.verification_status) {
    case 'verified':
      return null;
    case 'estimated':
      return { label: 'Estimate', tone: 'warning' };
    default:
      return { label: 'Unverified', tone: 'warning' };
  }
}

/** One food in a list: name, category, energy per serving, data-quality badge and (when known) suitability. */
export const FoodCard = memo(function FoodCard({ food, onPress }: { food: Food; onPress: () => void }) {
  const { spacing, colors } = useTheme();
  const { tight } = useResponsive();
  const badge = listBadge(food);
  const kcal = food.per_serving ? `${Math.round(food.per_serving.calories)} kcal · ${food.serving_description}` : food.serving_description;
  const suit = food.eligibility ? `, ${ELIGIBILITY_LABELS[food.eligibility.status].label}` : '';
  const badges =
    food.eligibility || badge ? (
      <View style={tight ? { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2 } : { alignItems: 'flex-end', gap: 4 }}>
        {food.eligibility ? <EligibilityBadge eligibility={food.eligibility} /> : null}
        {badge ? <Pill label={badge.label} tone={badge.tone} /> : null}
      </View>
    ) : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${food.name}, ${food.category_name}${food.per_serving ? `, ${Math.round(food.per_serving.calories)} calories per ${food.serving_description}` : ', no nutrition data yet'}${suit}${food.is_favourite ? ', favourite' : ''}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: spacing.md,
        alignItems: 'center',
        paddingVertical: spacing.sm,
        minHeight: MIN_TOUCH,
        opacity: pressed ? 0.8 : 1,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
      })}>
      <FoodImage uri={food.image_url} name={food.name} size={48} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={3}>
          {food.is_favourite ? '♥ ' : ''}
          {food.name}
        </Text>
        <Text variant="caption" tone="secondary" numberOfLines={2}>
          {food.category_name}
          {food.cuisine ? ` · ${food.cuisine}` : ''}
        </Text>
        <Text variant="caption" numberOfLines={2}>
          {kcal}
        </Text>
        {tight ? badges : null}
      </View>
      {tight ? null : badges}
    </Pressable>
  );
});
