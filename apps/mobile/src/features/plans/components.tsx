import { memo } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { Pill } from '@/components/ui/Pill';
import { PressableScale } from '@/components/ui/PressableScale';
import { Sticker, type StickerName } from '@/components/ui/Sticker';
import type { FoodVerificationStatus, Macros, Meal, MealPlanSummary, MealSlot, PlanValidation } from '@/types/api';
import { useResponsive } from '@/hooks/useResponsive';
import { fontFamilies, readableOn, useTheme, type FieldName } from '@/theme';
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

const SLOT_ART: Record<MealSlot, { sticker: StickerName; field: FieldName }> = {
  breakfast: { sticker: 'egg', field: 'sky' },
  morning_snack: { sticker: 'apple', field: 'leaf' },
  lunch: { sticker: 'rice', field: 'yolk' },
  afternoon_snack: { sticker: 'peanut', field: 'lilac' },
  dinner: { sticker: 'pot', field: 'peach' },
  custom: { sticker: 'plate', field: 'leaf' },
};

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
  const status = mode === 'review' ? REVIEW[meal.review_status] : STATUS[meal.status];
  // Small phones and large text give the words more room.
  const { tight } = useResponsive();
  const actionable = mode === 'track' && (onComplete || onSkip) && meal.status === 'planned';
  return (
    <PressableScale
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${slotLabel(meal)} at ${meal.scheduled_time}: ${meal.name}, ${Math.round(meal.totals.calories)} calories, ${status.label}`}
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
          {meal.scheduled_time} · {formatKcal(meal.totals.calories)}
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

/** A meal as one row of a list: for meals that are not the next thing to do. */
export const MealRow = memo(function MealRow({ meal, onPress, onComplete }: { meal: Meal; onPress: () => void; onComplete?: () => void }) {
  const { spacing } = useTheme();
  const { tight } = useResponsive();
  const status = STATUS[meal.status];
  return (
    <View style={{ flexDirection: tight ? 'column' : 'row', alignItems: tight ? 'stretch' : 'center', gap: tight ? spacing.xs : spacing.md }}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${slotLabel(meal)} at ${meal.scheduled_time}: ${meal.name}, ${Math.round(meal.totals.calories)} calories, ${status.label}`}
        onPress={onPress}
        style={{ flex: tight ? undefined : 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64, opacity: meal.status === 'skipped' ? 0.7 : 1 }}>
        <MealPhoto meal={meal} size={tight ? 48 : 60} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{slotLabel(meal)}</Text>
          <Text variant="caption" tone="secondary" numberOfLines={tight ? 5 : 3}>
            {meal.name}
          </Text>
          <Text variant="caption" tone="secondary">
            {meal.scheduled_time} · {formatKcal(meal.totals.calories)}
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

export function ValidationPanel({ validation, onValidate, validating }: { validation: PlanValidation | null; onValidate?: () => void; validating?: boolean }) {
  const { colors, spacing } = useTheme();
  const errors = validation?.issues.filter((i) => i.severity === 'error') ?? [];
  const warnings = validation?.issues.filter((i) => i.severity === 'warning') ?? [];
  return (
    <Card style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: spacing.xs }}>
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
              backgroundColor: active ? colors.text : colors.surface,
              borderWidth: 2.5,
              borderColor: active ? colors.text : done ? colors.success : colors.border,
            }}>
            <Text variant="caption" maxFontSizeMultiplier={1.2} style={{ color: active ? colors.background : colors.textSecondary, textTransform: 'uppercase' }}>
              {d.weekday}
            </Text>
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: active ? colors.accent : 'transparent',
              }}>
              <Text variant="bodyStrong" maxFontSizeMultiplier={1.3} style={{ color: active ? readableOn(colors.accent) : colors.text }}>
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
export function StatTiles({ tiles }: { tiles: { icon: StickerName; label: string; color: string; onPress?: () => void; hint?: string }[] }) {
  const { radii, spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm }}>
      {tiles.map((t) => {
        const style = { flex: 1, minHeight: 108, borderRadius: radii.xl, backgroundColor: t.color, alignItems: 'center' as const, justifyContent: 'center' as const, gap: spacing.xs, padding: spacing.sm };
        const body = (
          <>
            <Sticker name={t.icon} size={48} />
            <Text variant="label" align="center" style={{ color: readableOn(t.color) }}>
              {t.label}
            </Text>
          </>
        );
        return t.onPress ? (
          <PressableScale
            key={t.label}
            accessibilityRole="button"
            accessibilityLabel={t.label}
            accessibilityHint={t.hint}
            onPress={t.onPress}
            style={style}>
            {body}
          </PressableScale>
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
  const { tight } = useResponsive();
  const kcal = m.protein_g * 4 + m.carbs_g * 4 + m.fat_g * 9;
  const rows = [
    { label: 'Carbs', g: m.carbs_g, kcal: m.carbs_g * 4, color: colors.carbs },
    { label: 'Protein', g: m.protein_g, kcal: m.protein_g * 4, color: colors.protein },
    { label: 'Fat', g: m.fat_g, kcal: m.fat_g * 9, color: colors.fat },
  ];
  return (
    <View style={{ flexDirection: tight ? 'column' : 'row', justifyContent: 'space-between', gap: spacing.sm }}>
      {rows.map((r) => {
        const pct = kcal > 0 ? Math.round((r.kcal / kcal) * 100) : 0;
        return (
          <View key={r.label} style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flex: tight ? undefined : 1 }} accessibilityLabel={`${r.label} ${pct} percent of energy, ${Math.round(r.g)} grams`}>
            <View style={{ width: 12, height: 40, borderRadius: radii.pill, backgroundColor: colors.track, justifyContent: 'flex-end', overflow: 'hidden' }}>
              <View style={{ height: `${Math.max(6, pct)}%`, backgroundColor: r.color }} />
            </View>
            <View style={{ flexShrink: 1 }}>
              <Text variant="label">{r.label}</Text>
              <Text variant="caption" tone="secondary">
                <Text variant="caption" style={{ fontFamily: fontFamilies.semibold }}>{`${pct}%`}</Text>
                {` (${Math.round(r.g)} g)`}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}
