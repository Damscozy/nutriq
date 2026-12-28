import { usePathname } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { useToday } from '@/features/reminders/presentation/queries';
import { useSessionStore } from '@/stores/session-store';
import { openPaywall } from '../components/UpgradePrompt';
import { canShowPrompt, useSubscriptionStore } from '../state/subscriptionStore';
import { useSubscription } from './useSubscription';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days of use before the paywall opens by itself. Set EXPO_PUBLIC_PAYWALL_AFTER_DAYS=0 to test it straight away. */
export function paywallAfterDays(raw = process.env.EXPO_PUBLIC_PAYWALL_AFTER_DAYS): number {
  const n = raw?.trim() ? Number(raw) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : 3;
}

export function paywallDue(createdAt: string, days: number, now = Date.now()): boolean {
  return now - Date.parse(createdAt) >= days * DAY_MS;
}

/** Opens the paywall over Home for free users once their first days are up, then at most once per prompt cooldown. */
export function useAutoPaywall(): void {
  const createdAt = useSessionStore((s) => s.user?.created_at);
  const { status } = useSubscription();
  const onHome = usePathname() === '/';
  const today = useToday();
  const free = !!status && !status.has_premium_access;

  useEffect(() => {
    if (Platform.OS === 'web' || !onHome || !free || !createdAt || !paywallDue(createdAt, paywallAfterDays())) return;
    const show = () => {
      if (!canShowPrompt('after_days')) return;
      useSubscriptionStore.getState().markPromptShown('after_days');
      openPaywall('after_days');
    };
    // The last time it was shown is read from storage; asking earlier would show it on every launch.
    if (useSubscriptionStore.persist.hasHydrated()) return show();
    return useSubscriptionStore.persist.onFinishHydration(show);
  }, [createdAt, free, onHome, today]);
}
