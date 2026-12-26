import { memo } from 'react';
import { Text as RNText, type TextProps as RNTextProps } from 'react-native';

import { useTheme, type TypographyVariant } from '@/theme';

export interface TextProps extends RNTextProps {
  variant?: TypographyVariant;
  tone?: 'default' | 'secondary' | 'primary' | 'error' | 'warning' | 'inverse';
  align?: 'left' | 'center' | 'right';
}

/** Headings start out large, so they grow less than body text. */
const MAX_SCALE: Partial<Record<TypographyVariant, number>> = { display: 1.4, hero: 1.4, stat: 1.4, h1: 1.4, h2: 1.6 };

/** Themed text. Font scaling stays enabled (capped) so enlarged system fonts work without breaking layouts. */
export const Text = memo(function Text({ variant = 'body', tone = 'default', align, style, ...rest }: TextProps) {
  const { colors, typography } = useTheme();
  const color =
    tone === 'secondary'
      ? colors.textSecondary
      : tone === 'primary'
        ? colors.primary
        : tone === 'error'
          ? colors.error
          : tone === 'warning'
            ? colors.warning
            : tone === 'inverse'
              ? colors.onPrimary
              : colors.text;
  return (
    <RNText
      maxFontSizeMultiplier={MAX_SCALE[variant] ?? 1.8}
      {...rest}
      style={[typography[variant], { color, textAlign: align }, style]}
    />
  );
});
