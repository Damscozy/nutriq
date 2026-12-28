import { updateRepository } from './data/repositories/UpdateRepositoryImpl';
import { createUpdateUseCases } from './domain/usecases/updates';

export const updateUseCases = createUpdateUseCases(updateRepository);
