import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { addDaysISO } from '@/features/plans/domain/models/plan';
import { mealsApi, remindersApi } from '@/services/api/endpoints';
import { askForNotificationsOnce, clearReminders, configureNotifications, registerPushDevice, resyncReminders, startReminderListeners, syncReminders } from '../data/datasources/notifications';
import { queryKeys } from '@/services/query/client';
import { onSignOut } from '@/stores/session-store';
import type { ReminderSettings } from '@/types/api';
import { todayISO } from '@/utils/format';

export function useReminderSettings() {
  return useQuery({ queryKey: queryKeys.reminders, queryFn: ({ signal }) => remindersApi.getSettings({ signal }) });
}

export function useSaveReminderSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: ReminderSettings) => remindersApi.putSettings(s),
    onSuccess: (s) => qc.setQueryData(queryKeys.reminders, s),
  });
}

/** Today's date, brought up to date whenever the app returns to the foreground. */
export function useToday(): string {
  const [today, setToday] = useState(() => todayISO());
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setToday(todayISO());
    });
    return () => sub.remove();
  }, []);
  return today;
}

/** Upcoming meals used for reminders: today and the next two days. */
export function useUpcomingMeals(from: string) {
  const to = addDaysISO(from, 2);
  return useQuery({ queryKey: queryKeys.meals(from, to), queryFn: ({ signal }) => mealsApi.range(from, to, { signal }) });
}

/**
 * Keeps local reminders in step with the active plan and the settings, wires notification taps and actions, and
 * clears everything on sign-out so the next person on this device never gets someone else's reminders.
 */
export function useReminderSync(): void {
  const qc = useQueryClient();
  const settings = useReminderSettings();
  const today = useToday();
  const meals = useUpcomingMeals(today);

  // Back in the foreground: the timezone or notification permission may have changed since the last sync.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void resyncReminders().catch(() => undefined);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    void configureNotifications();
    const stop = startReminderListeners(qc);
    const unsub = onSignOut(() => void clearReminders());
    void registerPushDevice().catch(() => undefined);
    return () => {
      stop();
      unsub();
    };
  }, [qc]);

  useEffect(() => {
    if (!settings.data || !meals.data) return;
    const wanted = settings.data.meal_reminders_enabled && meals.data.some((m) => m.status === 'planned');
    void syncReminders(meals.data, settings.data)
      .then(() => (wanted ? askForNotificationsOnce() : undefined))
      .catch(() => undefined);
  }, [settings.data, meals.data]);
}
