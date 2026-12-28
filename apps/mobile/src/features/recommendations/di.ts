import { recommendationRepository } from './data/repositories/RecommendationRepositoryImpl';
import { createRecommendationUseCases } from './domain/usecases/recommendations';

export const recommendationUseCases = createRecommendationUseCases(recommendationRepository);
