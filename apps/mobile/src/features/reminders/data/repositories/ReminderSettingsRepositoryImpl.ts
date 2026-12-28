import { remindersApi } from '@/services/api/endpoints';

import type { ReminderSettingsRepository } from '../../domain/repositories/ReminderRepository';

export const reminderSettingsRepository: ReminderSettingsRepository = {
  get: (signal) => remindersApi.getSettings({ signal }),
  save: (settings) => remindersApi.putSettings(settings),
};
