import { ActivityIndicator, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';

/** Shown while the stored session is checked at launch, instead of a blank screen. */
export function AuthLoading() {
  const { colors, spacing } = useTheme();
  return (
    <View
      accessibilityLabel="Loading your account"
      accessibilityRole="progressbar"
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, backgroundColor: colors.background }}>
      <View style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
        <Text variant="h1" tone="inverse">
          N
        </Text>
      </View>
      <ActivityIndicator color={colors.primary} />
      <Text tone="secondary">Getting things ready…</Text>
    </View>
  );
}
