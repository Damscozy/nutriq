import { memo } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { Pill } from '@/components/ui/Pill';
import type { FoodVerificationStatus, Macros, Meal, MealPlanSummary, MealSlot, PlanValidation } from '@/types/api';
import { useResponsive } from '@/hooks/useResponsive';
import { onboardingDecor, useTheme } from '@/theme';
import { formatKcal, formatMoney } from '@/utils/format';
import { slotLabel } from './model';

export { Pill };

/** Plans from the rule-based engine are always labelled as such (contract: source "engine"). */
export function SourceBadge({ source }: { source: MealPlanSummary['source'] }) {
  return <Pill label={source === 'ai' ? 'AI-generated' : 'Rule-based planner'} tone="info" />;
}

const NOTE: Record<Exclude<FoodVerificationStatus, 'verified'>, string> = {
  estimated: 'Estimate · not yet reviewed',
  unverified: 'Unverified values',
  incomplete: 'Incomplete values',
  rejected: 'Values rejected',
};

export function VerificationNote({ status }: { status: FoodVerificationStatus }) {
  if (status === 'verified') return null;
  return <Pill label={NOTE[status]} tone="warning" />;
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

const SLOT_EMOJI: Record<MealSlot, string> = {
  breakfast: '🍳',
  morning_snack: '🍎',
  lunch: '🍛',
  afternoon_snack: '🥜',
  dinner: '🍲',
  custom: '🍽️',
};

/** Round meal photo, or a plate emoji when the meal has no image (never a stock photo that may not match). */
export function MealPhoto({ meal, size = 104 }: { meal: Pick<Meal, 'image_url' | 'slot' | 'name'>; size?: number }) {
  const { colors } = useTheme();
  if (meal.image_url) {
    return (
      <Image
        source={{ uri: meal.image_url }}
        accessibilityLabel={meal.name}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.surfaceMuted }}
      />
    );
  }
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: size * 0.42, lineHeight: size * 0.52 }}>{SLOT_EMOJI[meal.slot]}</Text>
    </View>
  );
}

/** Meal slot card: slot title, meal name, calories, a round photo and one clear action. */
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
  const { colors, spacing, radii, elevation } = useTheme();
  const status = mode === 'review' ? REVIEW[meal.review_status] : STATUS[meal.status];
  // Small phones (e.g. 320 pt wide) give the text more room.
  const narrow = useResponsive().width < 360;
  const actionable = mode === 'track' && (onComplete || onSkip) && meal.status === 'planned';
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${slotLabel(meal)} at ${meal.scheduled_time}: ${meal.name}, ${Math.round(meal.totals.calories)} calories, ${status.label}`}
      style={({ pressed }) => [
        elevation.card,
        {
          backgroundColor: colors.surface,
          borderRadius: radii.xl + 4,
          padding: spacing.lg,
          flexDirection: 'row',
          gap: spacing.md,
          alignItems: 'center',
          borderWidth: 1,
          borderColor: colors.border,
          opacity: mode === 'track' && meal.status === 'skipped' ? 0.7 : pressed ? 0.92 : 1,
        },
      ]}>
      <View style={{ flex: 1, gap: spacing.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
          <Text variant="h2">{slotLabel(meal)}</Text>
          {meal.status !== 'planned' || mode === 'review' ? <Pill label={status.label} tone={status.tone} /> : null}
        </View>
        <Text variant="bodyStrong" numberOfLines={2}>
          {meal.name}
        </Text>
        <Text variant="caption" tone="secondary">
          {meal.scheduled_time} · {formatKcal(meal.totals.calories)}
          {meal.estimated_cost !== null ? ` · ≈ ${formatMoney(meal.estimated_cost, meal.currency)}` : ''}
        </Text>
        {meal.is_favourite ? (
          <Text variant="caption" style={{ color: colors.fat }}>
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
      <MealPhoto meal={meal} size={narrow ? 72 : 104} />
    </Pressable>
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

/**
 * Horizontal week strip: tall rounded day pills. The selected day is filled; days before today with every meal
 * eaten get a success outline (`doneDates`).
 */
export function DayStrip({
  days,
  selected,
  onSelect,
  doneDates = [],
}: {
  days: { date: string; weekday: string; day: string }[];
  selected: string;
  onSelect: (d: string) => void;
  doneDates?: string[];
}) {
  const { colors, radii, spacing } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" contentContainerStyle={{ gap: spacing.sm, paddingVertical: spacing.xs }}>
      {days.map((d) => {
        const active = d.date === selected;
        const done = doneDates.includes(d.date);
        return (
          <Pressable
            key={d.date}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${d.weekday} ${d.day}${done ? ', all meals eaten' : ''}`}
            onPress={() => onSelect(d.date)}
            style={{
              width: 56,
              minHeight: 84,
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingVertical: spacing.sm,
              borderRadius: radii.pill,
              backgroundColor: active ? colors.primary : colors.surface,
              borderWidth: 1.5,
              borderColor: active ? colors.primary : done ? colors.success : colors.border,
            }}>
            <Text variant="caption" style={{ color: active ? colors.onPrimary : colors.textSecondary, textTransform: 'uppercase' }}>
              {d.weekday}
            </Text>
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: active ? colors.surface : 'transparent',
              }}>
              <Text variant="bodyStrong" style={{ color: active ? colors.primary : colors.text }}>
                {d.day}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Three coloured tiles (time, foods, calories), as in the meal design. */
export function StatTiles({ tiles }: { tiles: { icon: string; label: string; color: string; onPress?: () => void; hint?: string }[] }) {
  const { radii, spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm }}>
      {tiles.map((t) => {
        const style = { flex: 1, minHeight: 96, borderRadius: radii.xl, backgroundColor: t.color, alignItems: 'center' as const, justifyContent: 'center' as const, gap: spacing.xs, padding: spacing.sm };
        const body = (
          <>
            <Text style={{ fontSize: 24, lineHeight: 30 }} accessibilityElementsHidden importantForAccessibility="no">
              {t.icon}
            </Text>
            <Text variant="label" align="center" style={{ color: '#FFFFFF' }}>
              {t.label}
            </Text>
          </>
        );
        return t.onPress ? (
          <Pressable
            key={t.label}
            accessibilityRole="button"
            accessibilityLabel={t.label}
            accessibilityHint={t.hint}
            onPress={t.onPress}
            style={({ pressed }) => [style, { opacity: pressed ? 0.85 : 1 }]}>
            {body}
          </Pressable>
        ) : (
          <View key={t.label} accessibilityLabel={t.label} style={style}>
            {body}
          </View>
        );
      })}
    </View>
  );
}

/** Per-serving macro split: share of energy from each macro, with grams and a small vertical gauge. */
export function MacroSplit({ m }: { m: Macros }) {
  const { colors, spacing, radii } = useTheme();
  const kcal = m.protein_g * 4 + m.carbs_g * 4 + m.fat_g * 9;
  const rows = [
    { label: 'Carbs', g: m.carbs_g, kcal: m.carbs_g * 4, color: colors.water },
    { label: 'Protein', g: m.protein_g, kcal: m.protein_g * 4, color: onboardingDecor.progress },
    { label: 'Fat', g: m.fat_g, kcal: m.fat_g * 9, color: colors.primary },
  ];
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
      {rows.map((r) => {
        const pct = kcal > 0 ? Math.round((r.kcal / kcal) * 100) : 0;
        return (
          <View key={r.label} style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flex: 1 }} accessibilityLabel={`${r.label} ${pct} percent of energy, ${Math.round(r.g)} grams`}>
            <View style={{ width: 8, height: 40, borderRadius: radii.pill, backgroundColor: colors.track, justifyContent: 'flex-end', overflow: 'hidden' }}>
              <View style={{ height: `${Math.max(6, pct)}%`, backgroundColor: r.color }} />
            </View>
            <View>
              <Text variant="label">{r.label}</Text>
              <Text variant="caption" tone="secondary">
                <Text variant="caption" style={{ color: r.color, fontWeight: '600' }}>{`${pct}%`}</Text>
                {` (${Math.round(r.g)} g)`}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}
