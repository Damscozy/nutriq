import { View } from 'react-native';

import { Text } from './Text';

/** One large number with its label and an optional note. */
export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View style={{ flex: 1, minWidth: 130 }}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      <Text variant="stat">{value}</Text>
      {hint ? (
        <Text variant="caption" tone="secondary">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
