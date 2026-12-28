import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';

import { track } from '@/services/analytics/analytics';
import { queryKeys } from '@/services/query/client';
import { onSignOut, useSessionStore } from '@/stores/session-store';
import { billingProvider } from '../../data/datasources/revenueCatService';
import { subscriptionService } from '../../data/repositories/subscriptionService';
import { useSubscriptionStore } from '../state/subscriptionStore';
import { useSubscription } from './useSubscription';

/**
 * Keeps the subscription in step with the store and the server: identifies the user to RevenueCat after sign-in,
 * syncs on start, when the app returns to the foreground and when the store reports a change, and forgets the
 * user on sign-out. Mounted once for signed-in users.
 */
export function useSubscriptionLifecycle() {
  const qc = useQueryClient();
  const userId = useSessionStore((s) => (s.status === 'signedIn' ? (s.user?.id ?? null) : null));
  const { status } = useSubscription();
  const prevAccess = useRef<boolean | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const provider = billingProvider();
    const sync = async () => {
      try {
        const { status: s } = await subscriptionService.refresh('sync');
        if (cancelled) return;
        qc.setQueryData(queryKeys.subscriptionStatus, s);
        const pending = useSubscriptionStore.getState();
        if (pending.pendingPlanCode && s.has_premium_access) pending.clearPending();
      } catch {
        // Offline or server busy: the status query retries on its own.
      }
    };
    let unsubscribeStore = () => {};
    void (async () => {
      try {
        await provider.identify(userId);
      } catch {
        // The store is optional for using the app; purchases show as unavailable.
      }
      if (cancelled) return;
      unsubscribeStore = provider.onChange(() => void sync());
      await sync();
    })();
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') void sync();
    });
    return () => {
      cancelled = true;
      appState.remove();
      unsubscribeStore();
    };
  }, [userId, qc]);

  useEffect(
    () =>
      onSignOut(() => {
        useSubscriptionStore.getState().reset();
        void billingProvider()
          .reset()
          .catch(() => undefined);
      }),
    [],
  );

  // Analytics for server-confirmed transitions only.
  useEffect(() => {
    if (!status) return;
    const prev = prevAccess.current;
    prevAccess.current = status.has_premium_access;
    if (prev === null || prev === status.has_premium_access) return;
    track(status.has_premium_access ? 'subscription_activated' : 'subscription_expired', {
      tier: status.tier,
      plan_code: status.plan_code ?? undefined,
      platform: Platform.OS,
    });
  }, [status]);
}

/** Renders nothing; mounts the lifecycle hook. */
export function SubscriptionLifecycle() {
  useSubscriptionLifecycle();
  return null;
}
