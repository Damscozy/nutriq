import type { Meal } from '@/types/api';

/** How a meal's state reads on a card or row. */
export const MEAL_STATUS: Record<Meal['status'], { label: string; tone: 'neutral' | 'success' | 'warning' }> = {
  planned: { label: 'Planned', tone: 'neutral' },
  completed: { label: 'Eaten', tone: 'success' },
  skipped: { label: 'Skipped', tone: 'warning' },
};
