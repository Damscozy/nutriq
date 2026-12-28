import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { onSignOut } from '@/features/auth/presentation/state/session-store';
import { useMealAction, useUpcomingMeals } from '@/features/plans/presentation/queries';
import { useToday } from '@/hooks/useToday';

import { reminderUseCases } from '../../di';
import { useReminderSettings } from '../queries';

/**
 * Keeps local reminders in step with the active plan and the settings, wires notification taps and actions, and
 * clears everything on sign-out so the next person on this device never gets someone else's reminders.
 */
export function useReminderSync(): void {
  const settings = useReminderSettings().data;
  const meals = useUpcomingMeals(useToday()).data;
  const act = useMealAction();
  const latestAct = useRef(act);
  useEffect(() => {
    latestAct.current = act;
  }, [act]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void reminderUseCases.resync().catch(() => undefined);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const stop = reminderUseCases.start({
      onEaten: (id) => void latestAct.current(id, 'complete'),
      onOpenMeal: (id) => router.push({ pathname: '/meal/[id]', params: { id } }),
      onOpenHome: () => router.navigate('/'),
    });
    const unsub = onSignOut(() => void reminderUseCases.clear());
    return () => {
      stop();
      unsub();
    };
  }, []);

  useEffect(() => {
    if (settings && meals) void reminderUseCases.sync(meals, settings).catch(() => undefined);
  }, [settings, meals]);
}
