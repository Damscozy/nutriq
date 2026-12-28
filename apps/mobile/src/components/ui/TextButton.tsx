import { Pressable } from 'react-native';

import { Text, type TextProps } from './Text';

/** A tappable line of coloured text, for actions beside or under other content. */
export function TextButton({
  title,
  onPress,
  disabled,
  align,
  variant = 'label',
  role = 'button',
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  align?: TextProps['align'];
  variant?: TextProps['variant'];
  role?: 'button' | 'link';
}) {
  return (
    <Pressable accessibilityRole={role} onPress={onPress} disabled={disabled} hitSlop={8}>
      <Text tone="primary" variant={variant} align={align}>
        {title}
      </Text>
    </Pressable>
  );
}
