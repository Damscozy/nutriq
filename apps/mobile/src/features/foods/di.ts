import { foodRepository } from './data/repositories/FoodRepositoryImpl';
import { recentlyViewedRepository } from './data/repositories/RecentlyViewedRepositoryImpl';
import { createFoodUseCases } from './domain/usecases/foods';

export const foodUseCases = createFoodUseCases(foodRepository, recentlyViewedRepository);
