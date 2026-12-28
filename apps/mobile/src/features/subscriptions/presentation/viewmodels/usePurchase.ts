import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Platform } from 'react-native';

import { track } from '@/services/analytics/analytics';
import { queryKeys } from '@/services/query/client';
import type { SubscriptionStatus } from '@/types/api';

import { subscriptionUseCases } from '../../di';
import type { PaywallPlan, PaywallTrigger, PurchaseFlowResult } from '../../domain/models/subscription';
import { isWaiting } from '../../domain/usecases/paywall';
import { useSubscriptionStore } from '../state/subscriptionStore';

/** Purchase flow with backend verification. Only one purchase can run at a time. */
export function usePurchase(trigger: PaywallTrigger) {
  const qc = useQueryClient();
  const phase = useSubscriptionStore((s) => s.phase);
  const setPhase = useSubscriptionStore((s) => s.setPhase);
  const clearPending = useSubscriptionStore((s) => s.clearPending);
  const inFlight = useRef(false);
  const [result, setResult] = useState<PurchaseFlowResult | null>(null);

  const onStatus = (s: SubscriptionStatus) => qc.setQueryData(queryKeys.subscriptionStatus, s);
  const base = (p: PaywallPlan) => ({ trigger, plan_code: p.plan.code, tier: p.tier, billing_interval: p.interval, platform: Platform.OS });

  const purchase = async (p: PaywallPlan, replaceProductId?: string | null): Promise<PurchaseFlowResult | null> => {
    // No second purchase while one is running or a completed one is waiting for verification.
    if (inFlight.current || !p.pkg || isWaiting(phase)) return null;
    inFlight.current = true;
    setResult(null);
    track('purchase_started', { ...base(p), has_trial: p.trialEligible });
    setPhase('purchasing', p.plan.code);
    try {
      const r = await subscriptionUseCases.purchase(p.pkg, p.tier, onStatus, { onVerifying: () => setPhase('verifying'), replaceProductId });
      setResult(r);
      switch (r.kind) {
        case 'verified':
          clearPending();
          track('purchase_completed', base(p));
          void qc.invalidateQueries({ queryKey: ['subscriptions'] });
          break;
        case 'verification_pending':
          setPhase('awaiting_verification', p.plan.code);
          track('purchase_pending', { ...base(p), source: 'verification' });
          break;
        case 'store_pending':
          setPhase('store_pending', p.plan.code);
          track('purchase_pending', { ...base(p), source: 'store' });
          break;
        case 'cancelled':
          clearPending();
          track('purchase_cancelled', base(p));
          break;
        case 'failed':
          clearPending();
          track('purchase_failed', { ...base(p), error_code: r.reason });
          break;
      }
      return r;
    } catch {
      clearPending();
      const r: PurchaseFlowResult = { kind: 'failed', reason: 'unknown' };
      setResult(r);
      track('purchase_failed', { ...base(p), error_code: 'unknown' });
      return r;
    } finally {
      inFlight.current = false;
    }
  };

  return { purchase, result, phase, busy: phase === 'purchasing' || phase === 'verifying' };
}

/** Re-checks a purchase the server has not confirmed yet. */
export function useCheckPendingPurchase() {
  const qc = useQueryClient();
  const setPhase = useSubscriptionStore((s) => s.setPhase);
  const clearPending = useSubscriptionStore((s) => s.clearPending);
  const [checking, setChecking] = useState(false);
  const check = async (tier: SubscriptionStatus['tier']): Promise<boolean> => {
    if (checking) return false;
    setChecking(true);
    const previous = useSubscriptionStore.getState().phase;
    setPhase('verifying');
    try {
      const ok = await subscriptionUseCases.verify(tier, (s) => qc.setQueryData(queryKeys.subscriptionStatus, s), { attempts: 1 });
      if (ok) {
        clearPending();
        void qc.invalidateQueries({ queryKey: ['subscriptions'] });
      } else setPhase(previous === 'store_pending' ? 'store_pending' : 'awaiting_verification');
      return ok;
    } finally {
      setChecking(false);
    }
  };
  return { check, checking };
}
