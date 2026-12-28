import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useResponsive } from '@/hooks/useResponsive';
import { useTheme, type FieldName } from '@/theme';
import { Card } from './Card';
import { Pop, Title } from './motion';
import { Sticker, type StickerName } from './Sticker';
import { Text } from './Text';

/** The one strongly coloured card at the top of a page inside the app: its name, what it is for and its picture. */
export function PageHead({ title, note, field, sticker, children }: { title: string; note?: string; field: FieldName; sticker: StickerName; children?: ReactNode }) {
  const { fields, spacing } = useTheme();
  const { tight } = useResponsive();
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: fields[field] }}>
      <View style={{ flex: 1, gap: spacing.xs }}>
        <Title>{title}</Title>
        {note ? <Text>{note}</Text> : null}
        {children}
      </View>
      <Pop order={2}>
        <Sticker name={sticker} size={tight ? 60 : 84} tilt={6} />
      </Pop>
    </Card>
  );
}
