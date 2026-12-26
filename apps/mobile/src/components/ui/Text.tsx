import { memo } from 'react';
import { Text as RNText, type TextProps as RNTextProps } from 'react-native';

import { useTheme, type TypographyVariant } from '@/theme';

export interface TextProps extends RNTextProps {
  variant?: TypographyVariant;
  tone?: 'default' | 'secondary' | 'primary' | 'error' | 'warning' | 'inverse';
  align?: 'left' | 'center' | 'right';
}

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
      maxFontSizeMultiplier={variant === 'display' || variant === 'stat' || variant === 'hero' ? 1.4 : 1.8}
      {...rest}
      style={[typography[variant], { color, textAlign: align }, style]}
    />
  );
});
