import type { MessagePreferences } from '@/types/api';

export interface MessagePreferencesRepository {
  get(signal?: AbortSignal): Promise<MessagePreferences>;
  set(preferences: Omit<MessagePreferences, 'asked'>): Promise<MessagePreferences>;
}
