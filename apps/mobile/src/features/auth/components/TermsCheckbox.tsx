import { Linking, Pressable, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { MIN_TOUCH, useTheme } from '@/theme';

/** Where the Terms and Privacy Policy are published. Configure per environment; never hard-code a production URL. */
const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL || null;
const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL || null;

export function TermsCheckbox({ checked, onChange, error }: { checked: boolean; onChange: (v: boolean) => void; error?: string }) {
  const { colors, spacing } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel="I agree to the NutriQ Terms of Service and Privacy Policy"
        accessibilityHint={error}
        onPress={() => onChange(!checked)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: MIN_TOUCH }}>
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: 6,
            borderWidth: 2,
            borderColor: error ? colors.error : checked ? colors.primary : colors.border,
            backgroundColor: checked ? colors.primary : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          {checked ? (
            <Text variant="caption" tone="inverse">
              ✓
            </Text>
          ) : null}
        </View>
        <Text style={{ flex: 1 }}>
          I agree to the{' '}
          <Text tone="primary" onPress={TERMS_URL ? () => void Linking.openURL(TERMS_URL) : undefined}>
            Terms of Service
          </Text>{' '}
          and{' '}
          <Text tone="primary" onPress={PRIVACY_URL ? () => void Linking.openURL(PRIVACY_URL) : undefined}>
            Privacy Policy
          </Text>
          .
        </Text>
      </Pressable>
      {error ? (
        <Text variant="caption" tone="error" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
