import { Image, View } from 'react-native';

import { Sticker } from '@/components/ui/Sticker';
import { SLOT_ART } from '@/constants/slot-art';
import { useTheme } from '@/theme';
import type { Meal } from '@/types/api';

/** Meal photo, or the meal slot's sticker when there is no image (never a stock photo that may not match). */
export function MealPhoto({ meal, size = 104 }: { meal: Pick<Meal, 'image_url' | 'slot' | 'name'>; size?: number }) {
  const { colors, fields, radii } = useTheme();
  const borderRadius = size > 120 ? radii.xxl : radii.xl - 4;
  const art = SLOT_ART[meal.slot];
  if (meal.image_url) {
    return (
      <Image
        source={{ uri: meal.image_url }}
        accessibilityLabel={meal.name}
        style={{ width: size, height: size, borderRadius, backgroundColor: colors.surfaceMuted }}
      />
    );
  }
  // Large, the sticker stands on the page by itself. In a card it gets a tint, so the slots are easy to tell apart.
  if (size > 120) return <Sticker name={art.sticker} size={size} tilt={-6} />;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{ width: size, height: size, borderRadius, backgroundColor: fields[art.field], alignItems: 'center', justifyContent: 'center' }}>
      <Sticker name={art.sticker} size={size * 0.72} tilt={-6} />
    </View>
  );
}
