import { experimentRepository } from './data/repositories/ExperimentRepositoryImpl';
import { createExperimentUseCases } from './domain/usecases/experiments';

export const experimentUseCases = createExperimentUseCases(experimentRepository);
