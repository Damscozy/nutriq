import { View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { macroSplit, type ScaledNutrient } from '../../domain/usecases/portion';

/** Share of energy from protein, carbohydrate and fat for the selected portion. */
export function MacroBreakdown({ nutrients }: { nutrients: ScaledNutrient[] }) {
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
