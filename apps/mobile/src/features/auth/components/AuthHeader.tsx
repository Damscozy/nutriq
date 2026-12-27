import { View } from 'react-native';

import { Mascot, type Mood } from '@/components/ui/Mascot';
import { Text } from '@/components/ui/Text';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/theme';

/** Page title with Rodo beside it. */
export function AuthHeader({ title, subtitle, mood }: { title: string; subtitle: string; mood?: Mood }) {
  const { spacing } = useTheme();
  const { tight } = useResponsive();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <View style={{ flex: 1, gap: spacing.xs }}>
        <Text variant="h1" accessibilityRole="header">
          {title}
        </Text>
        <Text tone="secondary">{subtitle}</Text>
      </View>
      <Mascot size={tight ? 80 : 112} mood={mood} />
    </View>
  );
}
