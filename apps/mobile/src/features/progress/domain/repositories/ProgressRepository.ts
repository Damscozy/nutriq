import type { ProgressInsights, ProgressSummary, WeightEntry } from '@/types/api';

import type { Period } from '../models/period';

export interface ProgressRepository {
  summary(period: Period, end: string, signal?: AbortSignal): Promise<ProgressSummary>;
  weights(from: string, to: string, signal?: AbortSignal): Promise<WeightEntry[]>;
  deleteWeight(id: string): Promise<void>;
  insights(period: Period): Promise<ProgressInsights>;
}
