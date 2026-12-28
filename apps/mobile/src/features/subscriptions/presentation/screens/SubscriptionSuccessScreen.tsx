import { Redirect, router } from 'expo-router';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Mascot } from '@/components/ui/Mascot';
import { Confetti } from '@/components/ui/motion';
import { Screen } from '@/components/ui/Screen';
import { Sticker } from '@/components/ui/Sticker';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { PremiumBenefits } from '../components/PremiumBenefits';
import { useSubscription } from '../hooks/useSubscription';
import { renewalText } from '../../domain/usecases/subscriptionHelpers';

/** Shown only after the server has confirmed the subscription. */
export function SubscriptionSuccessScreen() {
  const { spacing, fields, radii } = useTheme();
  const { status } = useSubscription();
  // Never congratulate on an unverified purchase: without server-confirmed access, show the status screen.
  if (!status?.has_premium_access) return <Redirect href="/subscriptions/manage" />;
  const finish = () => {
    if (router.canDismiss()) router.dismissAll();
    else router.replace('/(tabs)');
  };
  return (
    <View style={{ flex: 1 }}>
    <Screen footer={<Button title="Start exploring" onPress={finish} />}>
      <View style={{ alignItems: 'center', gap: spacing.md, padding: spacing.xl, borderRadius: radii.xxl, backgroundColor: fields.leaf }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
          <Mascot size={120} mood="laugh" />
          <Sticker name="check" size={60} tilt={10} />
        </View>
        <Text variant="h1" align="center" accessibilityRole="header">
          Welcome to NutriQ {status.tier_name}
        </Text>
        <Text align="center">
          {status.is_trial ? 'Your free trial has started.' : 'Your subscription is active.'} {renewalText(status) ?? ''}
        </Text>
      </View>
      <PremiumBenefits title="Now unlocked" features={status.entitlements.map((e) => ({ ...e, description: e.daily_limit ? '' : 'Included.' }))} />
    </Screen>
    <Confetti />
    </View>
  );
}
