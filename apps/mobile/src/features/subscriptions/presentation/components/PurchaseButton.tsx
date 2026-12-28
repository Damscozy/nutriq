import { Button } from '@/components/ui/Button';
import type { PurchasePhase } from '../state/subscriptionStore';
import type { PaywallPlan } from '../../domain/models/subscription';
import { pricePerInterval } from '../../domain/usecases/priceFormatter';

export function purchaseLabel(plan: PaywallPlan | null, phase: PurchasePhase): string {
  if (phase === 'purchasing') return 'Opening the store…';
  if (phase === 'verifying') return 'Confirming your purchase…';
  if (phase === 'awaiting_verification' || phase === 'store_pending') return 'Waiting for confirmation';
  if (!plan?.pkg) return 'Choose a plan';
  if (plan.trialEligible && plan.pkg.product.introOffer?.kind === 'free_trial') return 'Start free trial';
  return `Subscribe for ${pricePerInterval(plan.pkg.product, plan.interval)}`;
}

export function PurchaseButton({ plan, phase, disabled, onPress }: { plan: PaywallPlan | null; phase: PurchasePhase; disabled?: boolean; onPress: () => void }) {
  const busy = phase === 'purchasing' || phase === 'verifying';
  const waiting = phase === 'awaiting_verification' || phase === 'store_pending';
  return (
    <Button
      title={purchaseLabel(plan, phase)}
      loading={busy}
      disabled={disabled || waiting || !plan?.pkg}
      accessibilityHint="Opens the store to confirm the subscription"
      onPress={onPress}
    />
  );
}
