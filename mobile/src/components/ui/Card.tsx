import type { ReactNode } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

export function Card({
  children,
  style,
  onPress,
  accessibilityLabel,
  tone = 'surface',
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
  tone?: 'surface' | 'secondary' | 'primary';
}) {
  const { colors, radii, spacing, shadows } = useTheme();
  const bg = tone === 'primary' ? colors.primary : tone === 'secondary' ? colors.secondary : colors.surface;
  const base: StyleProp<ViewStyle> = [
    { backgroundColor: bg, borderRadius: radii.xl, padding: spacing.lg, borderWidth: tone === 'surface' ? 1 : 0, borderColor: colors.border },
    tone === 'surface' ? shadows.sm : null,
    style,
  ];
  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        style={({ pressed }) => [base, { opacity: pressed ? 0.9 : 1 }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={base}>{children}</View>;
}
