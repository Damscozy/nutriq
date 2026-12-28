import { consentRepository } from './data/repositories/ConsentRepositoryImpl';
import { createConsentUseCases } from './domain/usecases/consent';

export const consentUseCases = createConsentUseCases(consentRepository);
