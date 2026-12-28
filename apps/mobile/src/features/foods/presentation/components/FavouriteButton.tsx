import { Pressable } from 'react-native';

import { Text } from '@/components/ui/Text';
import { MIN_TOUCH } from '@/theme';

export function FavouriteButton({ active, onPress, disabled }: { active: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={active ? 'Remove from favourites' : 'Add to favourites'}
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      testID="favourite-button"
      style={{ minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' }}>
      <Text variant="h2" tone={active ? 'error' : 'secondary'}>
        {active ? '♥' : '♡'}
      </Text>
    </Pressable>
  );
}
