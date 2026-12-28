import type { Meal, ReminderSettings } from '@/types/api';

import type { ReminderHandlers, ReminderNotifier, ReminderSettingsRepository } from '../repositories/ReminderRepository';

const VOICE_SAMPLE = 'Lunch in 10 minutes. Jollof rice with grilled chicken.';

export function createReminderUseCases(settings: ReminderSettingsRepository, notifier: ReminderNotifier) {
  return {
    settings: (signal?: AbortSignal) => settings.get(signal),
    saveSettings: (s: ReminderSettings) => settings.save(s),

    /** Starts notifications for a signed-in person. Returns a stop function. */
    start(handlers: ReminderHandlers): () => void {
      void notifier.configure();
      void notifier.registerDevice().catch(() => undefined);
      return notifier.listen(handlers);
    },
    /** Schedules reminders for the meals, and asks for permission only once there is something to remind about. */
    async sync(meals: Meal[], s: ReminderSettings): Promise<void> {
      await notifier.sync(meals, s);
      if (s.meal_reminders_enabled && meals.some((m) => m.status === 'planned')) await notifier.askOnce();
    },
    /** The timezone or permission may have changed while the app was away. */
    resync: () => notifier.resync(),
    /** Stops messages to this phone. Needs the session, so call it before sign-out ends it. */
    forgetDevice: () => notifier.unregisterDevice(),
    clear: () => notifier.clear(),

    permission: () => notifier.permission(),
    requestPermission: () => notifier.requestPermission(),
    exactAlarmsAllowed: () => notifier.exactAlarmsAllowed(),
    requestExactAlarms: () => notifier.requestExactAlarms(),
    playSample: (voice: ReminderSettings['voice']) => notifier.speak(VOICE_SAMPLE, voice),
  };
}
