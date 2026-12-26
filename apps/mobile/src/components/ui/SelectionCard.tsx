import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { useResponsive } from '@/hooks/useResponsive';
import { MIN_TOUCH, useTheme } from '@/theme';
import { PressableScale } from './PressableScale';
import { isStickerName, Sticker } from './Sticker';
import { Text } from './Text';

export interface SelectionCardProps {
  title: string;
  description?: string;
  selected: boolean;
  onPress: () => void;
  multi?: boolean;
  /** Optional sticker name (or emoji) shown on the left. Decorative. */
  icon?: string;
}

/** Large tappable option used across onboarding (radio or checkbox semantics). */
export const SelectionCard = memo(function SelectionCard({ title, description, selected, onPress, multi, icon }: SelectionCardProps) {
  const { colors, radii, spacing } = useTheme();
  const { tight } = useResponsive();
  return (
    <PressableScale
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={multi ? { checked: selected } : { selected }}
      accessibilityLabel={description ? `${title}. ${description}` : title}
      onPress={onPress}
      style={[
        styles.card,
        {
          borderRadius: radii.xl,
          padding: tight ? spacing.md : spacing.lg,
          gap: tight ? spacing.sm : 14,
          borderColor: selected ? colors.primary : colors.surface,
          backgroundColor: selected ? colors.secondary : colors.surface,
        },
      ]}>
      {icon ? (
        <View style={{ width: tight ? 38 : 48, alignItems: 'center' }}>{isStickerName(icon) ? <Sticker name={icon} size={tight ? 36 : 46} /> : <Text style={styles.emoji}>{icon}</Text>}</View>
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" style={selected ? { color: colors.onSecondary } : undefined}>
          {title}
        </Text>
        {description ? (
          <Text variant="caption" tone="secondary" style={selected ? { color: colors.onSecondary } : undefined}>
            {description}
          </Text>
        ) : null}
      </View>
      <View
        style={[
          styles.indicator,
          {
            borderRadius: multi ? 7 : 13,
            borderColor: selected ? colors.primary : colors.border,
            backgroundColor: selected ? colors.primary : 'transparent',
          },
        ]}>
        {selected ? <Text style={{ color: colors.onPrimary, fontSize: 14, lineHeight: 18 }}>✓</Text> : null}
      </View>
    </PressableScale>
  );
});

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', borderWidth: 2.5, minHeight: MIN_TOUCH + 24 },
  emoji: { fontSize: 24, lineHeight: 30 },
  indicator: { width: 26, height: 26, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
