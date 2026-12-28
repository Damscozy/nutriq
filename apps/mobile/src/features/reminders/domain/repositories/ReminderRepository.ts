import type { Meal, ReminderSettings } from '@/types/api';

export type NotificationPermission = 'granted' | 'denied' | 'undetermined';

export interface ReminderSettingsRepository {
  get(signal?: AbortSignal): Promise<ReminderSettings>;
  save(settings: ReminderSettings): Promise<ReminderSettings>;
}

/** What happens when the person answers a reminder. */
export interface ReminderHandlers {
  onEaten(mealId: string): void;
  onOpenMeal(mealId: string): void;
  onOpenHome(): void;
  /** A message from the dashboard; `screen` is what it wants to open. */
  onOpenMessage(screen: string): void;
}

/** The phone's own notifications. */
export interface ReminderNotifier {
  configure(): Promise<void>;
  permission(): Promise<NotificationPermission>;
  requestPermission(): Promise<boolean>;
  askOnce(): Promise<void>;
  exactAlarmsAllowed(): Promise<boolean>;
  requestExactAlarms(): Promise<boolean>;
  /** Replaces what is scheduled. Returns how many reminders are set. */
  sync(meals: Meal[], settings: ReminderSettings): Promise<number>;
  /** Applies the last meals and settings again. */
  resync(): Promise<void>;
  clear(): Promise<void>;
  listen(handlers: ReminderHandlers): () => void;
  registerDevice(): Promise<string | null>;
  unregisterDevice(): Promise<void>;
  speak(text: string, voice: ReminderSettings['voice']): void;
}
