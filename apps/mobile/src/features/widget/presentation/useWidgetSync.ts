import { useEffect } from 'react';

import { useDashboard } from '@/features/plans/presentation/queries';
import { useToday, useUpcomingMeals } from '@/features/reminders/presentation/queries';
import { useSeason } from '@/features/seasons/presentation/useSeason';
import { onSignOut } from '@/stores/session-store';

import { buildWidgetEntries, EMPTY_ENTRY, EVERYDAY_LOOK, widgetLook } from '../domain/entries';
import { updateMealWidget } from './MealWidget';

/** Keeps the home screen widget in step with today's meals, target and season, and empties it on sign-out. */
export function useWidgetSync(): void {
  const today = useToday();
  const meals = useUpcomingMeals(today).data;
  const targets = useDashboard(today).data?.targets;

  const season = useSeason();

  useEffect(() => onSignOut(() => void updateMealWidget([EMPTY_ENTRY], EVERYDAY_LOOK)), []);

  useEffect(() => {
    if (!meals) return;
    const target = targets && targets.method !== 'incomplete_profile' ? targets.calories : null;
    void updateMealWidget(buildWidgetEntries(meals, target, new Date()), widgetLook(season));
  }, [meals, targets, season]);
}
