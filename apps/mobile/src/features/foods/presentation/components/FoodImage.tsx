import { Image, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { fieldFor, useTheme } from '@/theme';

export function FoodImage({ uri, name, size = 56 }: { uri: string | null; name: string; size?: number }) {
  const { colors, fields, radii } = useTheme();
  if (uri) {
    return <Image source={{ uri }} accessibilityLabel={name} style={{ width: size, height: size, borderRadius: radii.lg, backgroundColor: colors.surfaceMuted }} />;
  }
  // No image on file: a neutral placeholder rather than a stock photo that may not match the food.
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{ width: size, height: size, borderRadius: radii.lg, backgroundColor: fields[fieldFor(name)], alignItems: 'center', justifyContent: 'center' }}>
      <Text variant={size > 80 ? 'display' : 'h2'}>{name.trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
}
