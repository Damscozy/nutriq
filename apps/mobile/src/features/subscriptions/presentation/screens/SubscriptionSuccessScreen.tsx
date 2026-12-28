import { Redirect } from 'expo-router';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Mascot } from '@/components/ui/Mascot';
import { Confetti } from '@/components/ui/motion';
import { Screen } from '@/components/ui/Screen';
import { Sticker } from '@/components/ui/Sticker';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { PremiumBenefits } from '../components/PremiumBenefits';
import { useSubscriptionSuccessViewModel } from '../viewmodels/useSubscriptionSuccessViewModel';

/** Shown only after the server has confirmed the subscription. */
export function SubscriptionSuccessScreen() {
  const { spacing, fields, radii } = useTheme();
  const { state, actions } = useSubscriptionSuccessViewModel();
  const { confirmed } = state;
  if (!confirmed) return <Redirect href="/subscriptions/manage" />;
  return (
    <View style={{ flex: 1 }}>
    <Screen footer={<Button title="Start exploring" onPress={actions.finish} />}>
      <View style={{ alignItems: 'center', gap: spacing.md, padding: spacing.xl, borderRadius: radii.xxl, backgroundColor: fields.leaf }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
          <Mascot size={120} mood="laugh" />
          <Sticker name="check" size={60} tilt={10} />
        </View>
        <Text variant="h1" align="center" accessibilityRole="header">
          Welcome to NutriQ {confirmed.tierName}
        </Text>
        <Text align="center">{confirmed.message}</Text>
      </View>
      <PremiumBenefits title="Now unlocked" features={confirmed.included} />
    </Screen>
    <Confetti />
    </View>
  );
}
