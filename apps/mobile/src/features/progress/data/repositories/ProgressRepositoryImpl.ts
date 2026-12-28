import { progressApi } from '@/services/api/endpoints';

import type { ProgressRepository } from '../../domain/repositories/ProgressRepository';

export const progressRepository: ProgressRepository = {
  summary: (period, end, signal) => progressApi.summary(period, end, { signal }),
  weights: (from, to, signal) => progressApi.weights(from, to, { signal }),
  deleteWeight: (id) => progressApi.deleteWeight(id),
  insights: (period) => progressApi.insights(period),
};
