import { useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { MIN_TOUCH, useTheme } from '@/theme';
import { FieldIcon } from './FieldIcon';

export function SearchField(props: TextInputProps & { label?: string }) {
  const [focused, setFocused] = useState(false);
  const { colors, radii, spacing, typography } = useTheme();
  return (
    <View style={[styles.box, { backgroundColor: colors.surface, borderColor: focused ? colors.primary : colors.border, borderRadius: radii.pill, paddingHorizontal: spacing.lg }]}>
      <FieldIcon name="search" color={focused ? colors.primary : colors.textSecondary} />
      <TextInput
        accessibilityLabel={props.label ?? 'Search'}
        placeholderTextColor={colors.textSecondary}
        returnKeyType="search"
        autoCorrect={false}
        clearButtonMode="while-editing"
        maxFontSizeMultiplier={1.6}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        style={[styles.input, typography.body, { color: colors.text, outlineWidth: 0, outlineStyle: 'solid' }, props.style]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', borderWidth: 2, gap: 8, minHeight: MIN_TOUCH + 4 },
  input: { flex: 1, minWidth: 0, paddingVertical: 10 },
});
