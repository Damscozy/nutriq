import type { ProgressInsights, ProgressSummary, WeightEntry } from '@/types/api';

export type Period = 'week' | 'month';

export interface ProgressRepository {
  summary(period: Period, end: string, signal?: AbortSignal): Promise<ProgressSummary>;
  weights(from: string, to: string, signal?: AbortSignal): Promise<WeightEntry[]>;
  deleteWeight(id: string): Promise<void>;
  insights(period: Period): Promise<ProgressInsights>;
}
