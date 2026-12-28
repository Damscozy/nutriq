import { Redirect } from 'expo-router';
import { View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Mascot } from '@/components/ui/Mascot';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Sticker } from '@/components/ui/Sticker';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { PaywallHeader } from '../components/PaywallHeader';
import { PremiumBenefits } from '../components/PremiumBenefits';
import { PurchaseButton } from '../components/PurchaseButton';
import { RestorePurchasesButton } from '../components/RestorePurchasesButton';
import { SubscriptionPlanSelector } from '../components/SubscriptionPlanSelector';
import { TRIGGER_LOOK } from '../look';
import { usePaywallViewModel } from '../viewmodels/usePaywallViewModel';

export function PaywallScreen() {
  const { fields, radii, spacing } = useTheme();
  const { state, actions } = usePaywallViewModel();
  const { headline, selected } = state;
  if (state.alreadyPremium) return <Redirect href="/subscriptions/manage" />;

  const look = TRIGGER_LOOK[state.trigger];
  return (
    <Screen
      footer={
        <View style={{ gap: spacing.xs }}>
          <PurchaseButton label={state.buyLabel} busy={state.buying} disabled={!state.canBuy} onPress={() => void actions.buy()} />
          {state.disclosure ? (
            <Text variant="caption" tone="secondary" align="center">
              {state.disclosure}
            </Text>
          ) : null}
        </View>
      }>
      <PaywallHeader title={state.title} onClose={actions.close} />
      <View style={{ backgroundColor: fields[look.field], borderRadius: radii.xxl, padding: spacing.xl, gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center' }}>
          <Mascot size={120} mood="happy" reactTo={selected?.plan.code} />
          <Sticker name={look.sticker} size={60} tilt={10} />
        </View>
        <Text variant="h1" align="center" accessibilityRole="header">
          {headline.title}
        </Text>
        <Text align="center">{headline.body}</Text>
      </View>

      {state.loading ? (
        <>
          <CardSkeleton />
          <CardSkeleton />
        </>
      ) : state.loadError ? (
        <ErrorState error={state.loadError} title="We couldn’t load the plans" onRetry={actions.retry} />
      ) : (
        <>
          <PremiumBenefits {...state.benefits} />
          {state.unavailableText ? (
            <Card style={{ gap: spacing.xs }}>
              <Text variant="bodyStrong">Purchases unavailable</Text>
              <Text tone="secondary">{state.unavailableText}</Text>
            </Card>
          ) : state.storeError ? (
            <ErrorState error={state.storeError} title="We couldn’t load prices from the store" onRetry={actions.retry} />
          ) : (
            <SubscriptionPlanSelector plans={state.plans} tier={state.tier} onTier={actions.setTier} selectedCode={selected?.plan.code ?? null} onSelect={actions.select} />
          )}
          {state.freePlanNote ? (
            <Text variant="caption" tone="secondary">
              {state.freePlanNote}
            </Text>
          ) : null}
          {state.waiting ? (
            <Card tone="secondary" style={{ gap: spacing.sm }}>
              <Text variant="bodyStrong">{state.waiting === 'payment' ? 'Payment pending' : 'Confirming your purchase'}</Text>
              <Text>
                {state.waiting === 'payment'
                  ? 'The store is waiting for the payment to be approved (for example Ask to Buy or a pending payment method). Your plan unlocks once the store confirms it.'
                  : 'The store accepted your purchase and we’re confirming it. This can take a minute. You won’t be asked to pay again.'}
              </Text>
              <Button title="Check again" variant="secondary" size="sm" loading={state.checking} onPress={actions.checkAgain} />
            </Card>
          ) : null}
          {state.failure ? (
            <Text tone="error" accessibilityLiveRegion="assertive">
              {state.failure}
            </Text>
          ) : null}
          {state.cancelled ? (
            <Text tone="secondary" accessibilityLiveRegion="polite">
              Purchase cancelled. You haven’t been charged.
            </Text>
          ) : null}
        </>
      )}

      <RestorePurchasesButton disabled={!state.canRestore} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.md }}>
        {state.legalLinks.map((l) => (
          <Text key={l.label} variant="caption" tone="primary" accessibilityRole="link" onPress={() => actions.openLink(l.url)}>
            {l.label}
          </Text>
        ))}
      </View>
      {state.selection ? (
        <Text variant="caption" tone="secondary" align="center">
          {state.selection}
        </Text>
      ) : null}
    </Screen>
  );
}
