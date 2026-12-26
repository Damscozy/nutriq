import { Children, type ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

/** Two or more buttons side by side. A button that does not fit, on a small phone or with large text, takes its own line. */
export function ButtonRow({ children }: { children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {Children.toArray(children).map((child, i) => (
        <View key={i} style={{ flexGrow: 1, maxWidth: '100%' }}>
          {child}
        </View>
      ))}
    </View>
  );
}
