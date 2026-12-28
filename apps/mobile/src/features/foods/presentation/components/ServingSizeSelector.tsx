import { Pressable, TextInput, View } from 'react-native';

import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { MIN_TOUCH, useTheme } from '@/theme';
import type { FoodServing, UnitConversion } from '@/types/api';
import { amountOf, amountStep, nudgeAmount, offeredUnits, pickServing, pickUnit, UNIT_LABELS, withAmount, type PortionSelection } from '../../domain/usecases/portion';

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
  const amount = amountOf(value);
  const text = Number.isFinite(amount) && amount > 0 ? String(Math.round(amount * 100) / 100) : '';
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
              onPress={() => onChange(pickServing(value, s.id))}
            />
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {offeredUnits(conversions).map((c) => (
          <Chip
            key={c.unit}
            label={UNIT_LABELS[c.unit] ?? c.unit}
            selected={value.kind === 'unit' && value.unit === c.unit}
            onPress={() => onChange(pickUnit(c.unit))}
          />
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm }}>
        <StepButton label="−" a11y="Decrease amount" onPress={() => onChange(nudgeAmount(value, -1))} disabled={!(amount > amountStep(value))} />
        <TextInput
          accessibilityLabel={value.kind === 'serving' ? 'Number of servings' : `Amount in ${UNIT_LABELS[value.unit] ?? value.unit}`}
          testID="portion-amount"
          keyboardType="decimal-pad"
          value={text}
          onChangeText={(t) => onChange(withAmount(value, Number(t.replace(',', '.'))))}
          maxFontSizeMultiplier={1.6}
          style={[
            typography.bodyStrong,
            { width: 88, minHeight: MIN_TOUCH, textAlign: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, color: colors.text },
          ]}
        />
        <StepButton label="+" a11y="Increase amount" onPress={() => onChange(nudgeAmount(value, 1))} />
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
