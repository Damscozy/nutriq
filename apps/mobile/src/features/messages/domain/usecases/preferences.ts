import type { MessagePreferences } from '@/types/api';

import type { MessagePreferencesRepository } from '../repositories/MessagePreferencesRepository';

export function createMessagePreferencesUseCases(repo: MessagePreferencesRepository, askForNotifications: () => Promise<unknown>) {
  return {
    get: (signal?: AbortSignal) => repo.get(signal),
    /** Saves the answer first: saying no to the phone's own question does not undo it. */
    async set({ news_push, news_email }: Omit<MessagePreferences, 'asked'>): Promise<MessagePreferences> {
      const saved = await repo.set({ news_push, news_email });
      if (news_push) await askForNotifications().catch(() => undefined);
      return saved;
    },
  };
}
