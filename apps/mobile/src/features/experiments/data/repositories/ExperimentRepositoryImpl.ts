import { experimentsApi } from '@/services/api/endpoints';

import type { ExperimentRepository } from '../../domain/repositories/ExperimentRepository';

export const experimentRepository: ExperimentRepository = {
  evaluate: (signal) => experimentsApi.evaluate({ signal }),
  recordExposure: (key) => experimentsApi.exposure(key),
  recordConversion: (key, input) => experimentsApi.conversion(key, input),
};
