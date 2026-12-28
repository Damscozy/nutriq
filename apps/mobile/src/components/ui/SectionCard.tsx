import type { ReactNode } from 'react';

import { useTheme } from '@/theme';
import { Card } from './Card';
import { Text } from './Text';

/** A card with a heading. */
export function SectionCard({ title, children }: { title: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text variant="h2">{title}</Text>
      {children}
    </Card>
  );
}
