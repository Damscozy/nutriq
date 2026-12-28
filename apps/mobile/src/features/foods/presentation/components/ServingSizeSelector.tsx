import { Pressable, TextInput, View } from 'react-native';

import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { MIN_TOUCH, useTheme } from '@/theme';
import type { FoodServing, UnitConversion } from '@/types/api';
import { UNIT_LABELS, type PortionSelection } from '../../domain/usecases/portion';

/** Serving chips (the food's own records) plus measurement units the backend says this food supports. */
export function ServingSizeSelector({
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
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm }}>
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
            { width: 88, minHeight: MIN_TOUCH, textAlign: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, color: colors.text },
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
