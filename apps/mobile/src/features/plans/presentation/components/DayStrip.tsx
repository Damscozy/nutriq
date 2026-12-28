import { Pressable, ScrollView, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { readableOn, useTheme } from '@/theme';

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
