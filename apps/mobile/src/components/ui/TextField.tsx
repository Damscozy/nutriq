import { useState, type ComponentRef, type Ref } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { sizes, useTheme } from '@/theme';
import { FieldIcon } from './FieldIcon';
import type { FieldIconName } from './fieldIcons';
import { Text } from './Text';

export interface TextFieldProps extends TextInputProps {
  label: string;
  /** What the field is for. `null` only where several short fields share one meaning. */
  icon: FieldIconName | null;
  error?: string;
  hint?: string;
  secureToggle?: boolean;
  /** Told when the password is shown or hidden again. */
  onReveal?: (shown: boolean) => void;
  suffix?: string;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}

export function TextField({ label, icon, error, hint, secureToggle, onReveal, secureTextEntry, suffix, style, ref, ...rest }: TextFieldProps) {
  const { colors, radii, spacing, typography } = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(!!secureTextEntry);
  // The icon stays beside the first line of a long field.
  const iconTop = rest.multiline ? { alignSelf: 'flex-start' as const, marginTop: 14 } : null;
  const borderColor = error ? colors.error : focused ? colors.primary : colors.border;
  return (
    <View style={{ gap: spacing.xs }}>
      <Text variant="label">{label}</Text>
      <View style={[styles.box, { borderColor, borderRadius: radii.lg, backgroundColor: colors.surface, paddingHorizontal: spacing.md }]}>
        {icon ? (
          <View style={iconTop}>
            <FieldIcon name={icon} color={error ? colors.error : focused ? colors.primary : colors.textSecondary} />
          </View>
        ) : null}
        <TextInput
          {...rest}
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          placeholderTextColor={colors.textSecondary}
          secureTextEntry={secureToggle ? hidden : secureTextEntry}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          maxFontSizeMultiplier={1.6}
          style={[styles.input, typography.body, { color: colors.text, outlineWidth: 0, outlineStyle: 'solid' }, rest.multiline && { textAlignVertical: 'top' as const }, style]}
        />
        {suffix ? (
          <Text variant="label" tone="secondary">
            {suffix}
          </Text>
        ) : null}
        {secureToggle ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
            onPress={() => {
              setHidden(!hidden);
              onReveal?.(hidden);
            }}
            hitSlop={8}
            style={styles.toggle}>
            <FieldIcon name={hidden ? 'eye' : 'eyeOff'} color={colors.primary} size={22} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text variant="caption" tone="error" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" tone="secondary">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', borderWidth: 2, minHeight: sizes.inputHeight, gap: 8 },
  input: { flex: 1, minWidth: 0, paddingVertical: 12 },
  toggle: { minHeight: sizes.minTouch, minWidth: 32, alignItems: 'center', justifyContent: 'center' },
});
