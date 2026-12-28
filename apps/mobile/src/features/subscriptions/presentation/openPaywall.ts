import { router } from 'expo-router';

import type { PaywallTrigger } from '../domain/models/subscription';

export function openPaywall(trigger: PaywallTrigger): void {
  router.push({ pathname: '/subscriptions/paywall', params: { trigger } });
}
