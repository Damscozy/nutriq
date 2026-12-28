import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';
import { Text } from './Text';
import { TextButton } from './TextButton';

/** A heading with an optional action and caption, above its content. */
export function Section({ title, action, onAction, caption, children }: { title: string; action?: string; onAction?: () => void; caption?: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm }}>
        <Text variant="h2" accessibilityRole="header" style={{ flex: 1 }}>
          {title}
        </Text>
        {action && onAction ? <TextButton title={action} onPress={onAction} /> : null}
      </View>
      {caption ? (
        <Text variant="caption" tone="secondary">
          {caption}
        </Text>
      ) : null}
      {children}
    </View>
  );
}
