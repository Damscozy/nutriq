import { hydrationRepository } from './data/repositories/HydrationRepositoryImpl';
import { createHydrationUseCases } from './domain/usecases/hydration';

export const hydrationUseCases = createHydrationUseCases(hydrationRepository);
