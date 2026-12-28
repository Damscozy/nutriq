import type { SubscriptionHistoryItem, SubscriptionOfferings, SubscriptionStatus } from '@/types/api';

/**
 * Our server's side of a subscription. It is the only source of truth for access: nothing the store reports unlocks
 * a feature on its own.
 */
export interface SubscriptionRepository {
  status(): Promise<SubscriptionStatus>;
  offerings(): Promise<SubscriptionOfferings>;
  history(limit: number): Promise<{ items: SubscriptionHistoryItem[] }>;
  /** Asks the server to read this user's purchases again. */
  refresh(kind: 'sync' | 'restore'): Promise<SubscriptionStatus>;
}
