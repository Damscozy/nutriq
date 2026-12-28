import type { ReactNode } from 'react';
import { View, type AccessibilityRole } from 'react-native';

import { useTheme } from '@/theme';

/** Lays chips, pills or small cards in rows that wrap. */
export function Wrap({ children, gap = 'xs', accessibilityRole }: { children: ReactNode; gap?: 'xs' | 'sm' | 'md'; accessibilityRole?: AccessibilityRole }) {
  const { spacing } = useTheme();
  return (
    <View accessibilityRole={accessibilityRole} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[gap] }}>
      {children}
    </View>
  );
}
