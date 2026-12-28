import { memo } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { PressableScale } from '@/components/ui/PressableScale';
import { Sticker } from '@/components/ui/Sticker';
import { Text } from '@/components/ui/Text';
import { SLOT_ART } from '@/constants/slot-art';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/theme';
import type { Meal } from '@/types/api';
import { clock12, formatKcal, formatMoney } from '@/utils/format';

import { slotLabel } from '../../domain/models/plan';
import { MEAL_STATUS } from './mealStatus';
import { MealPhoto } from './MealPhoto';

const REVIEW: Record<Meal['review_status'], { label: string; tone: 'neutral' | 'success' | 'error' }> = {
  pending: { label: 'To review', tone: 'neutral' },
  accepted: { label: 'Accepted', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'error' },
};

/** Meal slot card: slot title, meal name, calories, a round photo and one clear action. */
export const MealCard = memo(function MealCard({
  meal,
  mode = 'track',
  highlight = false,
  onPress,
  onComplete,
  onSkip,
}: {
  meal: Meal;
  mode?: 'track' | 'review';
  /** Fills the card with the meal slot's colour: for the one meal that is next. */
  highlight?: boolean;
  onPress?: () => void;
  onComplete?: () => void;
  onSkip?: () => void;
}) {
  const { colors, fields, spacing, radii, elevation } = useTheme();
  const status = mode === 'review' ? REVIEW[meal.review_status] : MEAL_STATUS[meal.status];
  // Small phones and large text give the words more room.
  const { tight } = useResponsive();
  const actionable = mode === 'track' && (onComplete || onSkip) && meal.status === 'planned';
  return (
    <PressableScale
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${slotLabel(meal)} at ${clock12(meal.scheduled_time)}: ${meal.name}, ${Math.round(meal.totals.calories)} calories, ${status.label}`}
      style={[
        {
          backgroundColor: highlight ? fields[SLOT_ART[meal.slot].field] : colors.surface,
          borderRadius: radii.xl,
          padding: spacing.lg,
          ...elevation.card,
          flexDirection: 'row',
          gap: spacing.md,
          alignItems: 'center',
          opacity: mode === 'track' && meal.status === 'skipped' ? 0.7 : 1,
        },
      ]}>
      <View style={{ flex: 1, gap: spacing.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
          <Text variant="h2">{slotLabel(meal)}</Text>
          {meal.status !== 'planned' || mode === 'review' ? <Pill label={status.label} tone={status.tone} /> : null}
        </View>
        <Text variant="bodyStrong" numberOfLines={tight ? 5 : 3}>
          {meal.name}
        </Text>
        <Text variant="caption" tone="secondary">
          {clock12(meal.scheduled_time)} · {formatKcal(meal.totals.calories)}
          {meal.estimated_cost !== null ? ` · ≈ ${formatMoney(meal.estimated_cost, meal.currency)}` : ''}
        </Text>
        {meal.is_favourite ? (
          <Text variant="caption" style={{ color: colors.warning }}>
            ★ Favourite
          </Text>
        ) : null}
        {actionable ? (
          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs, flexWrap: 'wrap' }}>
            {onComplete ? (
              <Button title="✓ Eaten" size="sm" fullWidth={false} accessibilityLabel="Mark as eaten" style={{ borderRadius: radii.pill }} onPress={onComplete} />
            ) : null}
            {onSkip ? <Button title="Skip" size="sm" variant="ghost" fullWidth={false} style={{ borderRadius: radii.pill, borderWidth: 0 }} onPress={onSkip} /> : null}
          </View>
        ) : null}
      </View>
      {highlight && !meal.image_url ? <Sticker name={SLOT_ART[meal.slot].sticker} size={tight ? 72 : 116} tilt={-6} /> : <MealPhoto meal={meal} size={tight ? 64 : 104} />}
    </PressableScale>
  );
});
