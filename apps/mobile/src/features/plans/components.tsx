import { memo } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Card, Text } from '@/components/ui';
import type { Meal, MealPlanSummary, PlanValidation, VerificationStatus } from '@/types/api';
import { MIN_TOUCH, useTheme } from '@/theme';
import { formatKcal, formatMoney } from '@/utils/format';
import { slotLabel } from './model';

export function Pill({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'success' | 'warning' | 'error' | 'info' }) {
  const { colors, radii, spacing } = useTheme();
  const bg =
    tone === 'success' ? colors.secondary : tone === 'warning' ? colors.warningSurface : tone === 'error' ? colors.errorSurface : colors.surfaceMuted;
  const fg = tone === 'success' ? colors.onSecondary : tone === 'warning' ? colors.text : tone === 'error' ? colors.error : colors.textSecondary;
  return (
    <View style={{ backgroundColor: bg, borderRadius: radii.pill, paddingHorizontal: spacing.sm, paddingVertical: 2, alignSelf: 'flex-start' }}>
      <Text variant="caption" style={{ color: fg }}>
        {label}
      </Text>
    </View>
  );
}

/** Plans from the rule-based engine are always labelled as such (contract: source "engine"). */
export function SourceBadge({ source }: { source: MealPlanSummary['source'] }) {
  return <Pill label={source === 'ai' ? 'AI-generated' : 'Rule-based planner'} tone="info" />;
}

export function VerificationNote({ status }: { status: VerificationStatus }) {
  if (status === 'verified') return null;
  return <Pill label={status === 'pending_review' ? 'Estimate · pending review' : 'Unverified values'} tone="warning" />;
}

const STATUS: Record<Meal['status'], { label: string; tone: 'neutral' | 'success' | 'warning' }> = {
  planned: { label: 'Planned', tone: 'neutral' },
  completed: { label: 'Eaten', tone: 'success' },
  skipped: { label: 'Skipped', tone: 'warning' },
};

const REVIEW: Record<Meal['review_status'], { label: string; tone: 'neutral' | 'success' | 'error' }> = {
  pending: { label: 'To review', tone: 'neutral' },
  accepted: { label: 'Accepted', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'error' },
};

export const MealCard = memo(function MealCard({
  meal,
  mode = 'track',
  onPress,
  onComplete,
  onSkip,
}: {
  meal: Meal;
  mode?: 'track' | 'review';
  onPress?: () => void;
  onComplete?: () => void;
  onSkip?: () => void;
}) {
  const { colors, spacing } = useTheme();
  const status = mode === 'review' ? REVIEW[meal.review_status] : STATUS[meal.status];
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={`${slotLabel(meal)} at ${meal.scheduled_time}: ${meal.name}, ${Math.round(meal.totals.calories)} calories, ${status.label}`}
      style={{ gap: spacing.sm, opacity: mode === 'track' && meal.status === 'skipped' ? 0.7 : 1 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm }}>
        <Text variant="label" tone="primary">
          {slotLabel(meal)} · {meal.scheduled_time}
        </Text>
        <Pill label={status.label} tone={status.tone} />
      </View>
      <Text variant="bodyStrong">{meal.name}</Text>
      <Text variant="caption" tone="secondary">
        {formatKcal(meal.totals.calories)} · P {Math.round(meal.totals.protein_g)} g · C {Math.round(meal.totals.carbs_g)} g · F{' '}
        {Math.round(meal.totals.fat_g)} g
        {meal.estimated_cost !== null ? ` · ≈ ${formatMoney(meal.estimated_cost, meal.currency)}` : ''}
      </Text>
      {mode === 'track' && (onComplete || onSkip) && meal.status === 'planned' ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {onComplete ? <Button title="Mark as eaten" size="sm" fullWidth={false} onPress={onComplete} /> : null}
          {onSkip ? <Button title="Skip" size="sm" variant="ghost" fullWidth={false} onPress={onSkip} /> : null}
        </View>
      ) : null}
      {meal.is_favourite ? (
        <Text variant="caption" style={{ color: colors.fat }}>
          ★ Favourite
        </Text>
      ) : null}
    </Card>
  );
});

export function ValidationPanel({ validation, onValidate, validating }: { validation: PlanValidation | null; onValidate?: () => void; validating?: boolean }) {
  const { colors, spacing } = useTheme();
  const errors = validation?.issues.filter((i) => i.severity === 'error') ?? [];
  const warnings = validation?.issues.filter((i) => i.severity === 'warning') ?? [];
  return (
    <Card style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text variant="bodyStrong">Nutrition check</Text>
        {validation ? <Pill label={validation.valid ? 'Passed' : `${errors.length} to fix`} tone={validation.valid ? 'success' : 'error'} /> : null}
      </View>
      {!validation ? <Text tone="secondary">This plan has not been checked yet.</Text> : null}
      {errors.map((i, n) => (
        <Text key={`e${n}`} tone="error" variant="caption">
          • {i.message}
          {i.date ? ` (${i.date})` : ''}
        </Text>
      ))}
      {warnings.map((i, n) => (
        <Text key={`w${n}`} variant="caption" style={{ color: colors.textSecondary }}>
          ⚠︎ {i.message}
          {i.date ? ` (${i.date})` : ''}
        </Text>
      ))}
      {onValidate ? <Button title="Check again" variant="secondary" size="sm" loading={validating} onPress={onValidate} /> : null}
    </Card>
  );
}

export function DayStrip({ days, selected, onSelect }: { days: { date: string; weekday: string; day: string }[]; selected: string; onSelect: (d: string) => void }) {
  const { colors, radii, spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }} accessibilityRole="tablist">
      {days.map((d) => {
        const active = d.date === selected;
        return (
          <Pressable
            key={d.date}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${d.weekday} ${d.day}`}
            onPress={() => onSelect(d.date)}
            style={{
              minWidth: MIN_TOUCH,
              minHeight: MIN_TOUCH + 8,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: radii.lg,
              backgroundColor: active ? colors.primary : colors.surface,
              borderWidth: 1,
              borderColor: active ? colors.primary : colors.border,
            }}>
            <Text variant="caption" style={{ color: active ? colors.onPrimary : colors.textSecondary }}>
              {d.weekday}
            </Text>
            <Text variant="label" style={{ color: active ? colors.onPrimary : colors.text }}>
              {d.day}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
