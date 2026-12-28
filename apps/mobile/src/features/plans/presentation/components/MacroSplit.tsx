import { View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { useResponsive } from '@/hooks/useResponsive';
import { fontFamilies, useTheme } from '@/theme';
import type { Macros } from '@/types/api';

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
