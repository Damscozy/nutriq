import { reminderUseCases } from '@/features/reminders/di';

import { messagePreferencesRepository } from './data/repositories/MessagePreferencesRepositoryImpl';
import { createMessagePreferencesUseCases } from './domain/usecases/preferences';

export const messagePreferencesUseCases = createMessagePreferencesUseCases(messagePreferencesRepository, () => reminderUseCases.requestPermission());
