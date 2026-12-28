import type { AnalyticsConsent } from '@/types/api';

export interface ConsentRepository {
  get(signal?: AbortSignal): Promise<AnalyticsConsent>;
  set(enabled: boolean): Promise<AnalyticsConsent>;
  startCollecting(): void;
  /** Drops anything unsent. */
  stopCollecting(): void;
}
