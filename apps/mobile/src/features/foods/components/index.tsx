import { memo } from 'react';
import { Image, Pressable, TextInput, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { Pill } from '@/components/ui/Pill';
import { MIN_TOUCH, useTheme } from '@/theme';
import type { Food, FoodDetail, FoodServing, UnitConversion } from '@/types/api';
import { macroSplit, UNIT_LABELS, verificationLabel, type PortionSelection, type ScaledNutrient } from '../services/portion';

export function FoodImage({ uri, name, size = 56 }: { uri: string | null; name: string; size?: number }) {
  const { colors, radii } = useTheme();
  if (uri) {
    return <Image source={{ uri }} accessibilityLabel={name} style={{ width: size, height: size, borderRadius: radii.lg, backgroundColor: colors.surfaceMuted }} />;
  }
  // No image on file: a neutral placeholder rather than a stock photo that may not match the food.
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{ width: size, height: size, borderRadius: radii.lg, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' }}>
      <Text variant={size > 80 ? 'display' : 'h2'}>{name.trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
}

export function VerificationBadge({ verification }: { verification: FoodDetail['verification'] }) {
  const v = verificationLabel(verification);
  return <Pill label={v.label} tone={v.tone === 'success' ? 'success' : v.tone === 'warning' ? 'warning' : 'neutral'} />;
}

function listBadge(f: Food): { label: string; tone: 'success' | 'warning' | 'neutral' } | null {
  if (!f.has_nutrition) return { label: 'No nutrition data yet', tone: 'neutral' };
  if (f.source.verification_status === 'verified') return null;
  return { label: f.source.verification_status === 'pending_review' ? 'Estimate / review' : 'Unverified', tone: 'warning' };
}

export const FoodRow = memo(function FoodRow({ food, onPress }: { food: Food; onPress: () => void }) {
  const { spacing, colors } = useTheme();
  const badge = listBadge(food);
  const kcal = food.per_serving ? `${Math.round(food.per_serving.calories)} kcal · ${food.serving_description}` : food.serving_description;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${food.name}, ${food.category_name}${food.per_serving ? `, ${Math.round(food.per_serving.calories)} calories per ${food.serving_description}` : ', no nutrition data yet'}`}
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
        <Text variant="bodyStrong" numberOfLines={1}>
          {food.name}
        </Text>
        <Text variant="caption" tone="secondary" numberOfLines={1}>
          {food.category_name}
          {food.cuisine ? ` · ${food.cuisine}` : ''}
        </Text>
        <Text variant="caption" numberOfLines={1}>
          {kcal}
        </Text>
      </View>
      {badge ? <Pill label={badge.label} tone={badge.tone} /> : null}
    </Pressable>
  );
});

/** Serving chips (the food's own records) plus measurement units the backend says this food supports. */
export function ServingSelector({
  servings,
  conversions,
  value,
  onChange,
}: {
  servings: FoodServing[];
  conversions: UnitConversion[];
  value: PortionSelection;
  onChange: (next: PortionSelection) => void;
}) {
  const { colors, spacing, radii, typography } = useTheme();
  const amount = value.kind === 'serving' ? value.count : value.quantity;
  const setAmount = (n: number) =>
    onChange(value.kind === 'serving' ? { ...value, count: n } : { ...value, quantity: n });
  const step = value.kind === 'serving' ? 0.5 : value.unit === 'g' || value.unit === 'ml' ? 10 : 0.5;
  const text = Number.isFinite(amount) && amount > 0 ? String(Math.round(amount * 100) / 100) : '';
  const units = conversions.filter((c) => c.basis !== 'serving' || ['cup', 'tbsp', 'tsp', 'fl_oz'].includes(c.unit));
  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="bodyStrong">Serving size</Text>
      {servings.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }} accessibilityRole="radiogroup">
          {servings.map((s) => (
            <Chip
              key={s.id}
              label={`${s.label} (${Math.round(s.grams)} g)`}
              selected={value.kind === 'serving' && value.servingId === s.id}
              onPress={() => onChange({ kind: 'serving', servingId: s.id, count: value.kind === 'serving' ? value.count : 1 })}
            />
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {units.map((c) => (
          <Chip
            key={c.unit}
            label={UNIT_LABELS[c.unit] ?? c.unit}
            selected={value.kind === 'unit' && value.unit === c.unit}
            onPress={() => onChange({ kind: 'unit', unit: c.unit, quantity: c.unit === 'g' || c.unit === 'ml' ? 100 : 1 })}
          />
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <StepButton label="−" a11y="Decrease amount" onPress={() => setAmount(Math.max(step, Math.round((amount - step) * 100) / 100))} disabled={!(amount > step)} />
        <TextInput
          accessibilityLabel={value.kind === 'serving' ? 'Number of servings' : `Amount in ${UNIT_LABELS[value.unit] ?? value.unit}`}
          testID="portion-amount"
          keyboardType="decimal-pad"
          value={text}
          onChangeText={(t) => setAmount(Number(t.replace(',', '.')))}
          maxFontSizeMultiplier={1.6}
          style={[
            typography.bodyStrong,
            { minWidth: 72, minHeight: MIN_TOUCH, textAlign: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, color: colors.text },
          ]}
        />
        <StepButton label="+" a11y="Increase amount" onPress={() => setAmount(Math.round(((amount > 0 ? amount : 0) + step) * 100) / 100)} />
        <Text tone="secondary">{value.kind === 'serving' ? 'serving(s)' : (UNIT_LABELS[value.unit] ?? value.unit)}</Text>
      </View>
    </View>
  );
}

function StepButton({ label, a11y, onPress, disabled }: { label: string; a11y: string; onPress: () => void; disabled?: boolean }) {
  const { colors, radii } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      disabled={disabled}
      onPress={onPress}
      style={{
        width: MIN_TOUCH,
        height: MIN_TOUCH,
        borderRadius: radii.pill,
        backgroundColor: colors.surfaceMuted,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.4 : 1,
      }}>
      <Text variant="h2">{label}</Text>
    </Pressable>
  );
}

export function MacroBar({ nutrients }: { nutrients: ScaledNutrient[] }) {
  const { colors, spacing, radii } = useTheme();
  const split = macroSplit(nutrients);
  if (!split) return null;
  const parts = [
    { key: 'protein', label: 'Protein', share: split.protein, color: colors.protein },
    { key: 'carbs', label: 'Carbs', share: split.carbs, color: colors.carbs },
    { key: 'fat', label: 'Fat', share: split.fat, color: colors.fat },
  ];
  return (
    <View style={{ gap: spacing.xs }}>
      <View
        accessible
        accessibilityLabel={`Energy from protein ${Math.round(split.protein * 100)}%, carbs ${Math.round(split.carbs * 100)}%, fat ${Math.round(split.fat * 100)}%`}
        style={{ flexDirection: 'row', height: 10, borderRadius: radii.pill, overflow: 'hidden' }}>
        {parts.map((p) => (
          <View key={p.key} style={{ flex: Math.max(p.share, 0.001), backgroundColor: p.color }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.md, flexWrap: 'wrap' }}>
        {parts.map((p) => (
          <Text key={p.key} variant="caption" tone="secondary">
            {p.label} {Math.round(p.share * 100)}%
          </Text>
        ))}
      </View>
    </View>
  );
}

export function NutrientTable({ nutrients, missing, names }: { nutrients: ScaledNutrient[]; missing: string[]; names: Record<string, string> }) {
  const { spacing, colors } = useTheme();
  return (
    <Card style={{ gap: spacing.xs }}>
      {nutrients.map((n) => (
        <View
          key={n.code}
          accessible
          accessibilityLabel={`${n.name}: ${n.amount} ${n.unit}${n.estimated ? ', estimated' : ''}`}
          style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <Text variant={n.code === 'energy_kcal' ? 'bodyStrong' : 'body'}>{n.name}</Text>
          <Text variant={n.code === 'energy_kcal' ? 'bodyStrong' : 'body'} testID={`nutrient-${n.code}`}>
            {n.estimated ? '≈ ' : ''}
            {n.amount} {n.unit}
          </Text>
        </View>
      ))}
      {missing.length > 0 ? (
        <Text variant="caption" tone="secondary" style={{ marginTop: spacing.xs }}>
          Not available for this food: {missing.map((c) => names[c] ?? c).join(', ')}. These are left out rather than shown as zero.
        </Text>
      ) : null}
    </Card>
  );
}
