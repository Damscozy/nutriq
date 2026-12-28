import { useEffect } from 'react';

import { useDashboard, useUpcomingMeals } from '@/features/plans/presentation/queries';
import { useToday } from '@/hooks/useToday';
import { useSeason } from '@/features/seasons/presentation/viewmodels/useSeason';
import { onSignOut } from '@/core/domain/sign-out';

import { buildWidgetEntries, EMPTY_ENTRY } from '../../domain/usecases/entries';
import { EVERYDAY_LOOK, widgetLook } from '../look';
import { updateMealWidget } from '../MealWidget';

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
