import { feedbackRepository } from './data/repositories/FeedbackRepositoryImpl';
import { createFeedbackUseCases } from './domain/usecases/feedback';

export const feedbackUseCases = createFeedbackUseCases(feedbackRepository);
