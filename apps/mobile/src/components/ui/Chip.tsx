import { memo } from 'react';
import { Pressable } from 'react-native';

import { MIN_TOUCH, useTheme } from '@/theme';
import { Text } from './Text';

export const Chip = memo(function Chip({
  label,
  selected,
  onPress,
  onRemove,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  onRemove?: () => void;
}) {
  const { colors, radii, spacing } = useTheme();
  const handler = onRemove ?? onPress;
  return (
    <Pressable
      accessibilityRole={onRemove ? 'button' : 'checkbox'}
      accessibilityState={onRemove ? undefined : { checked: !!selected }}
      accessibilityLabel={onRemove ? `Remove ${label}` : label}
      onPress={handler}
      disabled={!handler}
      style={({ pressed }) => ({
        minHeight: MIN_TOUCH - 4,
        maxWidth: '100%',
        justifyContent: 'center',
        paddingHorizontal: spacing.md,
        borderRadius: radii.pill,
        borderWidth: 2,
        borderColor: selected || onRemove ? colors.primary : colors.border,
        backgroundColor: selected || onRemove ? colors.secondary : colors.surface,
        opacity: pressed ? 0.85 : 1,
      })}>
      <Text variant="label" style={{ color: selected || onRemove ? colors.onSecondary : colors.text }}>
        {label}
        {onRemove ? '  ✕' : ''}
      </Text>
    </Pressable>
  );
});
