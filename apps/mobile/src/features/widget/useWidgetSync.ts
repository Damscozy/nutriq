import { useEffect } from 'react';

import { useDashboard } from '@/features/plans/hooks';
import { useToday, useUpcomingMeals } from '@/features/reminders/hooks';
import { onSignOut } from '@/stores/session-store';

import { buildWidgetEntries, EMPTY_ENTRY } from './entries';
import { updateMealWidget } from './MealWidget';

/** Keeps the home screen widget in step with today's meals and target, and empties it on sign-out. */
export function useWidgetSync(): void {
  const today = useToday();
  const meals = useUpcomingMeals(today).data;
  const targets = useDashboard(today).data?.targets;

  useEffect(() => onSignOut(() => updateMealWidget([EMPTY_ENTRY])), []);

  useEffect(() => {
    if (!meals) return;
    const target = targets && targets.method !== 'incomplete_profile' ? targets.calories : null;
    updateMealWidget(buildWidgetEntries(meals, target, new Date()));
  }, [meals, targets]);
}
