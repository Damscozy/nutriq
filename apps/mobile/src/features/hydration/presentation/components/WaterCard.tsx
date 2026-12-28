import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Button, ButtonRow, Card, Text } from '@/components/ui';
import { useGlide } from '@/components/ui/motion';
import { useTheme } from '@/theme';

import { useWaterCardViewModel } from '../viewmodels/useWaterCardViewModel';

/** Today's water with quick-add buttons. The card itself fills up. Works offline: logs are queued and counted straight away. */
export function WaterCard({ date, totalMl, targetMl }: { date: string; totalMl: number; targetMl: number }) {
  const { spacing, fields } = useTheme();
  const glide = useGlide('height');
  const { state, actions } = useWaterCardViewModel(date, totalMl, targetMl);
  const { total, share } = state;
  return (
    <Card style={{ gap: spacing.sm, overflow: 'hidden' }} onPress={actions.open} accessibilityLabel={`Water today: ${total} of ${targetMl} millilitres. Open water tracking`}>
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
        {state.quickAmounts.map((ml) => (
          <Button key={ml} title={`+ ${ml} ml`} variant="secondary" onPress={() => actions.log(ml)} accessibilityLabel={`Log ${ml} millilitres of water`} />
        ))}
      </ButtonRow>
    </Card>
  );
}
