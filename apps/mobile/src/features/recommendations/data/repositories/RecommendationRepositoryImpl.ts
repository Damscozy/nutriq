import { recommendationsApi } from '@/services/api/endpoints';

import type { RecommendationRepository } from '../../domain/repositories/RecommendationRepository';

export const recommendationRepository: RecommendationRepository = {
  foods: (slot, signal) => recommendationsApi.foods(slot, { signal }),
  react: async (input) => {
    await recommendationsApi.feedback(input);
  },
  learned: async (signal) => (await recommendationsApi.preferences({ signal })).items,
  answer: async (answer) => (await recommendationsApi.setPreference(answer)).items,
  reset: () => recommendationsApi.reset(),
};
