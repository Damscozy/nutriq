import { householdRepository } from './data/repositories/HouseholdRepositoryImpl';
import { createHouseholdUseCases } from './domain/usecases/households';

export const householdUseCases = createHouseholdUseCases(householdRepository);
