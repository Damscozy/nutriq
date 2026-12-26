import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { MIN_TOUCH, useTheme } from '@/theme';
import { Text } from './Text';

export function SearchField(props: TextInputProps & { label?: string }) {
  const { colors, radii, spacing, typography } = useTheme();
  return (
    <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.pill, paddingHorizontal: spacing.lg }]}>
      <Text tone="secondary" accessibilityElementsHidden importantForAccessibility="no">
        ⌕
      </Text>
      <TextInput
        accessibilityLabel={props.label ?? 'Search'}
        placeholderTextColor={colors.textSecondary}
        returnKeyType="search"
        autoCorrect={false}
        clearButtonMode="while-editing"
        maxFontSizeMultiplier={1.6}
        {...props}
        style={[styles.input, typography.body, { color: colors.text }, props.style]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', borderWidth: 2, gap: 8, minHeight: MIN_TOUCH + 4 },
  input: { flex: 1, minWidth: 0, paddingVertical: 10 },
});
