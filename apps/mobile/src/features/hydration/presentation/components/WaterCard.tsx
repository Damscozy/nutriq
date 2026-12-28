import { router } from 'expo-router';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Button, ButtonRow, Card, Text } from '@/components/ui';
import { useGlide } from '@/components/ui/motion';
import { useTheme } from '@/theme';
import { useLogWater, usePendingWater } from '../queries';

export const QUICK_AMOUNTS = [250, 500] as const;

/** Today's water with quick-add buttons. The card itself fills up. Works offline: logs are queued and counted straight away. */
export function WaterCard({ date, totalMl, targetMl }: { date: string; totalMl: number; targetMl: number }) {
  const { spacing, fields } = useTheme();
  const glide = useGlide('height');
  const pending = usePendingWater(date);
  const log = useLogWater();
  const total = totalMl + pending;
  const share = targetMl > 0 ? Math.min(1, total / targetMl) : 0;
  return (
    <Card style={{ gap: spacing.sm, overflow: 'hidden' }} onPress={() => router.push('/hydration')} accessibilityLabel={`Water today: ${total} of ${targetMl} millilitres. Open water tracking`}>
      <Animated.View style={[glide, { position: 'absolute', left: 0, right: 0, bottom: 0, height: `${share * 100}%`, backgroundColor: fields.sky }]} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text variant="h2">Water</Text>
        <Text variant="caption" tone="secondary">
          Details ›
        </Text>
      </View>
      <Text tone="secondary">
        {(total / 1000).toFixed(2).replace(/0$/, '')} of {(targetMl / 1000).toFixed(1)} litres today
      </Text>
      <ButtonRow>
        {QUICK_AMOUNTS.map((ml) => (
          <Button key={ml} title={`+ ${ml} ml`} variant="secondary" onPress={() => log(ml)} accessibilityLabel={`Log ${ml} millilitres of water`} />
        ))}
      </ButtonRow>
    </Card>
  );
}
