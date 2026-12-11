import { router } from 'expo-router';
import { View } from 'react-native';

import { Button, Card, ProgressBar, Text } from '@/components/ui';
import { useTheme } from '@/theme';
import { useLogWater, usePendingWater } from './hooks';

export const QUICK_AMOUNTS = [250, 500] as const;

/** Today's water with quick-add buttons. Works offline: logs are queued and counted straight away. */
export function WaterCard({ date, totalMl, targetMl }: { date: string; totalMl: number; targetMl: number }) {
  const { spacing, colors } = useTheme();
  const pending = usePendingWater(date);
  const log = useLogWater();
  const total = totalMl + pending;
  return (
    <Card style={{ gap: spacing.sm }} onPress={() => router.push('/hydration')} accessibilityLabel="Open water tracking">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text variant="h2">Water</Text>
        <Text variant="caption" tone="secondary">
          Details ›
        </Text>
      </View>
      <Text tone="secondary">
        {(total / 1000).toFixed(2).replace(/0$/, '')} of {(targetMl / 1000).toFixed(1)} litres today
      </Text>
      <ProgressBar value={targetMl > 0 ? total / targetMl : 0} color={colors.water} label={`Water today: ${total} of ${targetMl} millilitres`} />
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {QUICK_AMOUNTS.map((ml) => (
          <View key={ml} style={{ flex: 1 }}>
            <Button title={`+ ${ml} ml`} variant="secondary" onPress={() => log(ml)} accessibilityLabel={`Log ${ml} millilitres of water`} />
          </View>
        ))}
      </View>
    </Card>
  );
}
