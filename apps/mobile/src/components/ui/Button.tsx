import * as Haptics from 'expo-haptics';
import { memo, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { MIN_TOUCH, sizes, useTheme } from '@/theme';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  title: string;
  variant?: ButtonVariant;
  loading?: boolean;
  icon?: ReactNode;
  /** Shown after the title, e.g. an arrow on a Continue button. */
  trailingIcon?: ReactNode;
  fullWidth?: boolean;
  size?: 'md' | 'sm';
  style?: StyleProp<ViewStyle>;
}

export const Button = memo(function Button({
  title,
  variant = 'primary',
  loading = false,
  disabled,
  icon,
  trailingIcon,
  fullWidth = true,
  size = 'md',
  style,
  onPress,
  ...rest
}: ButtonProps) {
  const { colors, radii, spacing } = useTheme();
  const isDisabled = disabled || loading;
  const bg =
    variant === 'primary' ? colors.primary : variant === 'secondary' ? colors.secondary : variant === 'danger' ? colors.error : 'transparent';
  const fg =
    variant === 'primary' || variant === 'danger' ? colors.onPrimary : variant === 'secondary' ? colors.onSecondary : colors.primary;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={(e) => {
        void Haptics.selectionAsync().catch(() => undefined);
        onPress?.(e);
      }}
      style={[
        styles.base,
        {
          backgroundColor: bg,
          borderRadius: radii.pill,
          minHeight: size === 'md' ? sizes.buttonHeight : MIN_TOUCH,
          paddingHorizontal: size === 'md' ? spacing.xl : spacing.lg,
          paddingVertical: spacing.xs,
          maxWidth: '100%',
          opacity: isDisabled ? 0.45 : 1,
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
        },
        variant === 'ghost' && { borderWidth: 2, borderColor: colors.primary },
        style,
      ]}
      {...rest}>
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.row}>
          {icon}
          <Text variant="bodyStrong" align="center" style={{ color: fg, flexShrink: 1 }}>
            {title}
          </Text>
          {trailingIcon}
        </View>
      )}
    </PressableScale>
  );
});

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%' },
});
