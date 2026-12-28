import { mealPlanRepository } from './data/repositories/MealPlanRepositoryImpl';
import { mealRepository } from './data/repositories/MealRepositoryImpl';
import { createPlanUseCases } from './domain/usecases/plans';

export const planUseCases = createPlanUseCases(mealPlanRepository, mealRepository);
