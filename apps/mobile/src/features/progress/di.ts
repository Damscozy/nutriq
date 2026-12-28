import { progressRepository } from './data/repositories/ProgressRepositoryImpl';
import { createProgressUseCases } from './domain/usecases/progress';

export const progressUseCases = createProgressUseCases(progressRepository);
