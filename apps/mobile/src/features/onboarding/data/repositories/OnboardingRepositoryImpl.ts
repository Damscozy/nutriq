import { onboardingApi } from '@/services/api/endpoints';

import type { OnboardingRepository } from '../../domain/repositories/OnboardingRepository';

export const onboardingRepository: OnboardingRepository = {
  load: (signal) => onboardingApi.get({ signal }),
  saveStep: async (step, body) => {
    await onboardingApi.saveStep(step as never, body as never);
  },
  complete: () => onboardingApi.complete(),
};
