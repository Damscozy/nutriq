import { Redirect } from 'expo-router';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Confetti, Title } from '@/components/ui/motion';
import { Scene } from '@/components/ui/Scene';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { PremiumBenefits } from '../components/PremiumBenefits';
import { useSubscriptionSuccessViewModel } from '../viewmodels/useSubscriptionSuccessViewModel';

/** Shown only after the server has confirmed the subscription. */
export function SubscriptionSuccessScreen() {
  const { spacing } = useTheme();
  const { state, actions } = useSubscriptionSuccessViewModel();
  const { confirmed } = state;
  if (!confirmed) return <Redirect href="/subscriptions/manage" />;
  return (
    <View style={{ flex: 1 }}>
    <Screen
      field="leaf"
      stage={
        <View style={{ gap: spacing.sm, paddingTop: spacing.lg }}>
          <Title align="center">{`Welcome to NutriQ ${confirmed.tierName}`}</Title>
          <Text align="center">{confirmed.message}</Text>
          <Scene size={132} mood="laugh" says="Let’s eat!" left="star" right="check" />
        </View>
      }
      footer={<Button title="Start exploring" onPress={actions.finish} />}>
      <PremiumBenefits title="Now unlocked" features={confirmed.included} />
    </Screen>
    <Confetti />
    </View>
  );
}
