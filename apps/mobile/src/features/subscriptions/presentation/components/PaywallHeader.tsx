import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { MIN_TOUCH, useTheme } from '@/theme';

export function PaywallHeader({ title, onClose }: { title: string; onClose: () => void }) {
  const { colors, spacing, radii } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md }}>
      <Text variant="label" tone="secondary" accessibilityRole="header">
        {title}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close"
        hitSlop={8}
        onPress={onClose}
        style={{ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radii.pill, backgroundColor: colors.surfaceMuted }}>
        <Text variant="h2" style={{ color: colors.text }}>
          ×
        </Text>
      </Pressable>
    </View>
  );
}
