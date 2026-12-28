import { useEffect, useState } from 'react';
import { AppState, Linking } from 'react-native';

import { errorMessage } from '@/core/domain/errors';
import { useUpcomingMeals } from '@/features/plans/presentation/queries';
import { useToday } from '@/hooks/useToday';
import type { ReminderSettings } from '@/types/api';

import { reminderUseCases } from '../../di';
import type { NotificationPermission } from '../../domain/repositories/ReminderRepository';
import { leadExample, reminderTimesValid } from '../../domain/usecases/settings';
import { useReminderSettings, useSaveReminderSettings } from '../queries';

export function useReminderSettingsViewModel() {
  const query = useReminderSettings();
  return { state: { settings: query.data, error: query.isError ? query.error : null }, actions: { retry: () => void query.refetch() } };
}

/** What the phone allows. Checked again on return, because both can be changed in the phone's settings. */
function usePhonePermissions() {
  const [permission, setPermission] = useState<NotificationPermission | null>(null);
  const [exact, setExact] = useState(true);
  useEffect(() => {
    const check = () => {
      void reminderUseCases.permission().then(setPermission);
      void reminderUseCases.exactAlarmsAllowed().then(setExact);
    };
    check();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && check());
    return () => sub.remove();
  }, []);
  return {
    permission,
    exact,
    allowNotifications: async () => {
      if (permission === 'denied') return void Linking.openSettings();
      setPermission((await reminderUseCases.requestPermission()) ? 'granted' : 'denied');
    },
    allowExactAlarms: () => void reminderUseCases.requestExactAlarms().then(setExact),
  };
}

/** The form for settings that have loaded. Nothing is saved until the person taps Save. */
export function useReminderFormViewModel(initial: ReminderSettings) {
  const save = useSaveReminderSettings();
  const [settings, setSettings] = useState(initial);
  const phone = usePhonePermissions();
  const meals = useUpcomingMeals(useToday()).data ?? [];
  const valid = reminderTimesValid(settings);
  return {
    state: {
      settings,
      example: leadExample(meals, settings),
      valid,
      saving: save.isPending,
      saved: save.isSuccess && !save.isPending,
      error: save.error ? errorMessage(save.error) : valid ? null : 'Start water reminders before they end.',
      notificationsOff: phone.permission !== 'granted',
      mustOpenSettings: phone.permission === 'denied',
      mayBeLate: !phone.exact,
    },
    actions: {
      set: (patch: Partial<ReminderSettings>) => setSettings((s) => ({ ...s, ...patch })),
      save: () => save.mutate(settings),
      allowNotifications: () => void phone.allowNotifications(),
      allowExactAlarms: phone.allowExactAlarms,
      playSample: () => reminderUseCases.playSample(settings.voice),
    },
  };
}
