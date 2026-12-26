import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';
import { PressableScale } from './PressableScale';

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
  const { colors, radii, spacing, elevation } = useTheme();
  const bg = tone === 'primary' ? colors.primary : tone === 'secondary' ? colors.secondary : colors.surface;
  const base: StyleProp<ViewStyle> = [
    { backgroundColor: bg, borderRadius: radii.xl, padding: spacing.xl },
    tone === 'surface' ? elevation.card : null,
    style,
  ];
  if (onPress) {
    return (
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        style={base}>
        {children}
      </PressableScale>
    );
  }
  return <View style={base}>{children}</View>;
}
