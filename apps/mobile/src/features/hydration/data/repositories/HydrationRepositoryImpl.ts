import { hydrationApi } from '@/services/api/endpoints';

import type { HydrationRepository } from '../../domain/repositories/HydrationRepository';

export const hydrationRepository: HydrationRepository = {
  day: (date, signal) => hydrationApi.day(date, { signal }),
  history: (from, to, signal) => hydrationApi.history(from, to, { signal }),
  recommendation: (signal) => hydrationApi.recommendation({ signal }),
  deleteEntry: (id) => hydrationApi.deleteEntry(id),
  setTarget: async (ml) => {
    await hydrationApi.setTarget(ml);
  },
};
