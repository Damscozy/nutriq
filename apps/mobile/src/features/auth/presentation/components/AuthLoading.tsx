import { ActivityIndicator, View } from 'react-native';

import { Mascot } from '@/components/ui/Mascot';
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
      <Mascot size={120} />
      <ActivityIndicator color={colors.primary} />
      <Text tone="secondary">Getting things ready…</Text>
    </View>
  );
}
