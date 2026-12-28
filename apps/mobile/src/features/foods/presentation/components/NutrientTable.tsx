import { View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import type { ScaledNutrient } from '../../domain/usecases/portion';

/** Every nutrient for the selected portion; missing nutrients are listed, never shown as zero. */
export function NutrientTable({ nutrients, missing, names }: { nutrients: ScaledNutrient[]; missing: string[]; names: Record<string, string> }) {
  const { spacing, colors } = useTheme();
  return (
    <Card style={{ gap: spacing.xs }}>
      {nutrients.map((n) => (
        <View
          key={n.code}
          accessible
          accessibilityLabel={`${n.name}: ${n.amount} ${n.unit}${n.estimated ? ', estimated' : ''}`}
          style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.sm, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: colors.border }}>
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
