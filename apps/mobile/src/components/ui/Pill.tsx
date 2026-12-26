import { View } from 'react-native';

import { useTheme } from '@/theme';
import { Text } from './Text';

/** Small status label. */
export function Pill({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'success' | 'warning' | 'error' | 'info' }) {
  const { colors, radii, spacing } = useTheme();
  const bg =
    tone === 'success' ? colors.secondary : tone === 'warning' ? colors.warningSurface : tone === 'error' ? colors.errorSurface : colors.surfaceMuted;
  const fg = tone === 'success' ? colors.onSecondary : tone === 'warning' ? colors.text : tone === 'error' ? colors.error : colors.textSecondary;
  return (
    <View style={{ backgroundColor: bg, borderRadius: radii.pill, paddingHorizontal: spacing.sm, paddingVertical: 2, alignSelf: 'flex-start', maxWidth: '100%' }}>
      <Text variant="caption" style={{ color: fg }}>
        {label}
      </Text>
    </View>
  );
}
