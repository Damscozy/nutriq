import type { HydrationDay, HydrationHistoryPoint, HydrationRecommendation } from '@/types/api';

export interface HydrationRepository {
  day(date: string, signal?: AbortSignal): Promise<HydrationDay>;
  history(from: string, to: string, signal?: AbortSignal): Promise<HydrationHistoryPoint[]>;
  recommendation(signal?: AbortSignal): Promise<HydrationRecommendation>;
  deleteEntry(id: string): Promise<void>;
  setTarget(ml: number): Promise<void>;
}
