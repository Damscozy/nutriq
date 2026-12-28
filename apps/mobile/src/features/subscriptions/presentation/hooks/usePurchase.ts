import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Platform } from 'react-native';

import { track } from '@/services/analytics/analytics';
import { queryKeys } from '@/services/query/client';
import type { SubscriptionStatus } from '@/types/api';
import { purchaseAndVerify, restoreAndVerify, verifyWithBackend } from '../../domain/usecases/purchaseService';
import { useSubscriptionStore } from '../state/subscriptionStore';
import type { PaywallPlan, PaywallTrigger, PurchaseFlowResult } from '../../domain/models/subscription';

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
    if (inFlight.current || !p.pkg || phase === 'awaiting_verification' || phase === 'store_pending') return null;
    inFlight.current = true;
    setResult(null);
    track('purchase_started', { ...base(p), has_trial: p.trialEligible });
    setPhase('purchasing', p.plan.code);
    try {
      const r = await purchaseAndVerify(p.pkg, p.tier, onStatus, { onVerifying: () => setPhase('verifying'), replaceProductId });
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

  return { purchase, result, phase, busy: phase === 'purchasing' || phase === 'verifying', clearResult: () => setResult(null) };
}

/** Re-checks a purchase the server has not confirmed yet. */
export function useCheckPendingPurchase() {
  const qc = useQueryClient();
  const pendingPlan = useSubscriptionStore((s) => s.pendingPlanCode);
  const setPhase = useSubscriptionStore((s) => s.setPhase);
  const clearPending = useSubscriptionStore((s) => s.clearPending);
  const [checking, setChecking] = useState(false);
  const check = async (tier: SubscriptionStatus['tier']): Promise<boolean> => {
    if (checking) return false;
    setChecking(true);
    const previous = useSubscriptionStore.getState().phase;
    setPhase('verifying');
    try {
      const ok = await verifyWithBackend(tier, (s) => qc.setQueryData(queryKeys.subscriptionStatus, s), { attempts: 1 });
      if (ok) {
        clearPending();
        void qc.invalidateQueries({ queryKey: ['subscriptions'] });
      } else setPhase(previous === 'store_pending' ? 'store_pending' : 'awaiting_verification');
      return ok;
    } finally {
      setChecking(false);
    }
  };
  return { check, checking, pendingPlan };
}

export type RestoreResult = { kind: 'restored'; status: SubscriptionStatus } | { kind: 'nothing' } | { kind: 'error'; message: string };

export function useRestorePurchases() {
  const qc = useQueryClient();
  const [restoring, setRestoring] = useState(false);
  const [result, setResult] = useState<RestoreResult | null>(null);
  const restore = async (): Promise<RestoreResult | null> => {
    if (restoring) return null;
    setRestoring(true);
    setResult(null);
    try {
      const status = await restoreAndVerify((s) => qc.setQueryData(queryKeys.subscriptionStatus, s));
      const r: RestoreResult = status.has_premium_access ? { kind: 'restored', status } : { kind: 'nothing' };
      if (r.kind === 'restored') {
        track('purchase_restored', { tier: status.tier, plan_code: status.plan_code ?? undefined, platform: Platform.OS });
        useSubscriptionStore.getState().clearPending();
      }
      void qc.invalidateQueries({ queryKey: ['subscriptions'] });
      setResult(r);
      return r;
    } catch (e) {
      const r: RestoreResult = { kind: 'error', message: restoreErrorMessage(e) };
      setResult(r);
      return r;
    } finally {
      setRestoring(false);
    }
  };
  return { restore, restoring, result };
}

function restoreErrorMessage(e: unknown): string {
  const code = (e as { code?: string })?.code;
  if (code === 'STORE_UNAVAILABLE') return 'Purchases aren’t available on this device or build.';
  if (code === 'NETWORK_ERROR' || code === 'OFFLINE' || code === 'TIMEOUT' || code === '10' || code === '35') {
    return 'We couldn’t reach the store. Check your connection and try again.';
  }
  if (code === 'SERVICE_UNAVAILABLE') return 'We couldn’t confirm your purchases right now. Please try again shortly.';
  return 'We couldn’t restore your purchases. Please try again.';
}
