import { reminderNotifier } from './data/datasources/notifications';
import { reminderSettingsRepository } from './data/repositories/ReminderSettingsRepositoryImpl';
import { createReminderUseCases } from './domain/usecases/reminders';

export const reminderUseCases = createReminderUseCases(reminderSettingsRepository, reminderNotifier);
