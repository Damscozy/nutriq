import { usePathname } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { useSessionStore } from '@/features/auth/presentation/state/session-store';
import { useFlags } from '@/features/experiments/presentation/queries';
import { featureOn } from '@/features/experiments/domain/usecases/experiments';
import { useToday } from '@/hooks/useToday';

import { paywallAfterDays, paywallDue } from '../../domain/usecases/paywall';
import { openPaywall } from '../openPaywall';
import { useSubscription } from '../queries';
import { canShowPrompt, useSubscriptionStore } from '../state/subscriptionStore';

/**
 * Opens the paywall over Home for free users once their first days are up, then at most once per prompt
 * cooldown. EXPO_PUBLIC_PAYWALL_AFTER_DAYS=0 opens it straight away, for testing.
 */
export function useAutoPaywall(): void {
  const createdAt = useSessionStore((s) => s.user?.created_at);
  const { status } = useSubscription();
  const onHome = usePathname() === '/';
  const today = useToday();
  const flags = useFlags();
  // Waits for the answer: a paywall that was switched off must not flash up while the switches load.
  const allowed = !flags.isPending && featureOn(flags.data, 'auto_paywall');
  const free = !!status && !status.has_premium_access;

  useEffect(() => {
    if (Platform.OS === 'web' || !allowed || !onHome || !free || !createdAt || !paywallDue(createdAt, paywallAfterDays(process.env.EXPO_PUBLIC_PAYWALL_AFTER_DAYS))) return;
    const show = () => {
      if (!canShowPrompt('after_days')) return;
      useSubscriptionStore.getState().markPromptShown('after_days');
      openPaywall('after_days');
    };
    // The last time it was shown is read from storage; asking earlier would show it on every launch.
    if (useSubscriptionStore.persist.hasHydrated()) return show();
    return useSubscriptionStore.persist.onFinishHydration(show);
  }, [allowed, createdAt, free, onHome, today]);
}
