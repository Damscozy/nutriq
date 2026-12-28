import { assistantRepository } from './data/repositories/AssistantRepositoryImpl';
import { createAssistantUseCases } from './domain/usecases/assistant';

export const assistantUseCases = createAssistantUseCases(assistantRepository);
