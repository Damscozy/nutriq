import { memo } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/theme';
import type { Meal } from '@/types/api';
import { clock12, formatKcal } from '@/utils/format';

import { slotLabel } from '../../domain/models/plan';
import { MealPhoto } from './MealPhoto';
import { MEAL_STATUS } from './mealStatus';

/** A meal as one row of a list: for meals that are not the next thing to do. */
export const MealRow = memo(function MealRow({ meal, onPress, onComplete }: { meal: Meal; onPress: () => void; onComplete?: () => void }) {
  const { spacing } = useTheme();
  const { tight } = useResponsive();
  const status = MEAL_STATUS[meal.status];
  return (
    <View style={{ flexDirection: tight ? 'column' : 'row', alignItems: tight ? 'stretch' : 'center', gap: tight ? spacing.xs : spacing.md }}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${slotLabel(meal)} at ${clock12(meal.scheduled_time)}: ${meal.name}, ${Math.round(meal.totals.calories)} calories, ${status.label}`}
        onPress={onPress}
        style={{ flex: tight ? undefined : 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64, opacity: meal.status === 'skipped' ? 0.7 : 1 }}>
        <MealPhoto meal={meal} size={tight ? 48 : 60} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{slotLabel(meal)}</Text>
          <Text variant="caption" tone="secondary" numberOfLines={tight ? 5 : 3}>
            {meal.name}
          </Text>
          <Text variant="caption" tone="secondary">
            {clock12(meal.scheduled_time)} · {formatKcal(meal.totals.calories)}
          </Text>
        </View>
      </PressableScale>
      {/* Below the meal, the action lines up with the text rather than the photo. */}
      <View style={tight ? { marginLeft: 48 + spacing.md } : undefined}>
        {meal.status !== 'planned' ? (
          <Pill label={status.label} tone={status.tone} />
        ) : onComplete ? (
          <Button title="Log" size="sm" variant="secondary" fullWidth={false} accessibilityLabel={`Mark ${slotLabel(meal)} as eaten`} onPress={onComplete} />
        ) : null}
      </View>
    </View>
  );
});
