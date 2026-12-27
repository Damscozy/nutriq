import { View } from 'react-native';

import { Appear } from '@/components/ui/motion';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';

export function FormError({ message }: { message: string | null | undefined }) {
  const { colors, radii, spacing } = useTheme();
  if (!message) return null;
  return (
    <Appear key={message}>
    <View accessibilityRole="alert" style={{ backgroundColor: colors.errorSurface, borderRadius: radii.md, padding: spacing.md }}>
      <Text variant="label" style={{ color: colors.error }}>
        {message}
      </Text>
    </View>
    </Appear>
  );
}
