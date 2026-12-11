import { View } from 'react-native';

import { useIsOnline } from '@/stores/network-store';
import { useTheme } from '@/theme';
import { Text } from './Text';

export function OfflineBanner() {
  const online = useIsOnline();
  const { colors, spacing } = useTheme();
  if (online) return null;
  return (
    <View
      accessibilityRole="alert"
      style={{ backgroundColor: colors.warningSurface, paddingVertical: spacing.sm, paddingHorizontal: spacing.xl }}>
      <Text variant="caption" style={{ color: colors.text }}>
        You’re offline. Showing saved data; changes will sync when you reconnect.
      </Text>
    </View>
  );
}
