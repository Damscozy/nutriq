import type { ReactNode } from 'react';
import { View, type AccessibilityRole } from 'react-native';

import { useTheme } from '@/theme';

/** Lays chips, pills or small cards in rows that wrap. */
export function Wrap({
  children,
  gap = 'xs',
  ...a11y
}: {
  children: ReactNode;
  gap?: 'xs' | 'sm' | 'md';
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
}) {
  const { spacing } = useTheme();
  return (
    <View {...a11y} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[gap] }}>
      {children}
    </View>
  );
}
