import { Redirect, router } from 'expo-router';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { PremiumBenefits } from '../components/PremiumBenefits';
import { useSubscription } from '../hooks/useSubscription';
import { renewalText } from '../utils/subscriptionHelpers';

/** Shown only after the server has confirmed the subscription. */
export function SubscriptionSuccessScreen() {
  const { spacing, colors, radii } = useTheme();
  const { status } = useSubscription();
  // Never congratulate on an unverified purchase: without server-confirmed access, show the status screen.
  if (!status?.has_premium_access) return <Redirect href="/subscriptions/manage" />;
  const finish = () => {
    if (router.canDismiss()) router.dismissAll();
    else router.replace('/(tabs)');
  };
  return (
    <Screen footer={<Button title="Start exploring" onPress={finish} />}>
      <View style={{ alignItems: 'center', gap: spacing.md, paddingTop: spacing.xxl }}>
        <View style={{ width: 72, height: 72, borderRadius: radii.pill, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="display" style={{ color: colors.primary }}>
            ✓
          </Text>
        </View>
        <Text variant="h1" align="center" accessibilityRole="header">
          Welcome to NutriQ {status.tier_name}
        </Text>
        <Text tone="secondary" align="center">
          {status.is_trial ? 'Your free trial has started.' : 'Your subscription is active.'} {renewalText(status) ?? ''}
        </Text>
      </View>
      <PremiumBenefits title="Now unlocked" features={status.entitlements.map((e) => ({ ...e, description: e.daily_limit ? '' : 'Included.' }))} />
    </Screen>
  );
}
