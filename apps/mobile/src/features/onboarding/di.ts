import { onboardingRepository } from './data/repositories/OnboardingRepositoryImpl';
import { createOnboardingUseCases } from './domain/usecases/onboarding';

export const onboardingUseCases = createOnboardingUseCases(onboardingRepository);
