import { View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/theme';
import type { ScaledNutrient } from '../../domain/usecases/portion';

const MAIN = [
  { code: 'energy_kcal', label: 'Energy' },
  { code: 'protein', label: 'Protein' },
  { code: 'carbohydrate', label: 'Carbs' },
  { code: 'fat', label: 'Fat' },
];

/** Energy and macros for the selected portion, as large figures. A missing value shows a dash, never 0. */
export function NutritionSummary({ nutrients, grams }: { nutrients: ScaledNutrient[]; grams: number }) {
  const { spacing, colors, radii } = useTheme();
  const { tight } = useResponsive();
  const by = Object.fromEntries(nutrients.map((n) => [n.code, n]));
  return (
    <View style={{ gap: spacing.xs }}>
      <Text variant="label" accessibilityLiveRegion="polite" testID="portion-grams">
        For {Math.round(grams * 10) / 10} g
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {MAIN.map((m) => {
          const n = by[m.code];
          return (
            <View
              key={m.code}
              accessible
              accessibilityLabel={n ? `${m.label} ${n.estimated ? 'about ' : ''}${n.amount} ${n.unit}` : `${m.label} not available`}
              style={{ flexGrow: 1, flexBasis: tight ? '45%' : 0, padding: spacing.sm, borderRadius: radii.md, backgroundColor: colors.surfaceMuted, alignItems: 'center', gap: 2 }}>
              <Text variant="bodyStrong" testID={`summary-${m.code}`}>
                {n ? `${n.estimated ? '≈' : ''}${Math.round(n.amount)}` : '–'}
              </Text>
              <Text variant="caption" tone="secondary">
                {m.label}
                {n ? ` (${n.unit})` : ''}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}
