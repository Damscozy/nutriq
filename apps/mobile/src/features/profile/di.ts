import { profileRepository } from './data/repositories/ProfileRepositoryImpl';
import { createProfileUseCases } from './domain/usecases/profile';

export const profileUseCases = createProfileUseCases(profileRepository);
