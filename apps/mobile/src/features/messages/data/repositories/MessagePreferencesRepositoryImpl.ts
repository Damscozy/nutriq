import { messagesApi } from '@/services/api/endpoints';

import type { MessagePreferencesRepository } from '../../domain/repositories/MessagePreferencesRepository';

export const messagePreferencesRepository: MessagePreferencesRepository = {
  get: (signal) => messagesApi.preferences({ signal }),
  set: (preferences) => messagesApi.setPreferences(preferences),
};
