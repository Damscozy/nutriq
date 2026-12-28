import { appIconRepository } from './data/repositories/AppIconRepositoryImpl';
import { createAppIconUseCases } from './domain/usecases/appIcon';

export const appIconUseCases = createAppIconUseCases(appIconRepository);
