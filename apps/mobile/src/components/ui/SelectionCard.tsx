import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { MIN_TOUCH, useTheme } from '@/theme';
import { Text } from './Text';

export interface SelectionCardProps {
  title: string;
  description?: string;
  selected: boolean;
  onPress: () => void;
  multi?: boolean;
  /** Optional emoji shown on the left (decorative). */
  icon?: string;
}

/** Large tappable option used across onboarding (radio or checkbox semantics). */
export const SelectionCard = memo(function SelectionCard({ title, description, selected, onPress, multi, icon }: SelectionCardProps) {
  const { colors, radii, spacing, elevation } = useTheme();
  return (
    <Pressable
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={multi ? { checked: selected } : { selected }}
      accessibilityLabel={description ? `${title}. ${description}` : title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        elevation.card,
        {
          borderRadius: radii.xl,
          padding: spacing.lg,
          borderColor: selected ? colors.primary : colors.border,
          backgroundColor: selected ? colors.primary : colors.surface,
          opacity: pressed ? 0.9 : 1,
        },
      ]}>
      {icon ? (
        <Text style={styles.icon} accessibilityElementsHidden importantForAccessibility="no">
          {icon}
        </Text>
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" style={selected ? { color: colors.onPrimary } : undefined}>
          {title}
        </Text>
        {description ? (
          <Text variant="caption" tone="secondary" style={selected ? { color: colors.onPrimary, opacity: 0.8 } : undefined}>
            {description}
          </Text>
        ) : null}
      </View>
      <View
        style={[
          styles.indicator,
          {
            borderRadius: multi ? 7 : 13,
            borderColor: selected ? colors.onPrimary : colors.border,
            backgroundColor: selected ? colors.onPrimary : 'transparent',
          },
        ]}>
        {selected ? <Text style={{ color: colors.primary, fontSize: 14, lineHeight: 18 }}>✓</Text> : null}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, minHeight: MIN_TOUCH + 16, gap: 14 },
  icon: { fontSize: 24, lineHeight: 30, width: 32, textAlign: 'center' },
  indicator: { width: 26, height: 26, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
