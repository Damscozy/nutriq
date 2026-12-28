import type { Meal, MealPlan } from '@/types/api';

import { consumedFrom, nextMeal, planReadiness, slotLabel } from '../domain/models/plan';
import { addDaysISO, nextMonday } from '@/utils/dates';

export function meal(over: Partial<Meal> = {}): Meal {
  return {
    id: 'm1', plan_id: 'p1', date: '2026-12-14', slot: 'lunch', custom_label: null, scheduled_time: '13:00', name: 'Jollof rice',
    description: '', image_url: null, instructions: [], prep_minutes: null, items: [],
    totals: { calories: 600, protein_g: 30, carbs_g: 80, fat_g: 15 }, estimated_cost: null, currency: 'NGN',
    status: 'planned', completed_at: null, review_status: 'pending', recommendation_reason: null, is_favourite: false,
    updated_at: '2026-12-11T00:00:00Z', ...over,
  };
}

function plan(meals: Meal[], validation: MealPlan['validation']): MealPlan {
  return {
    id: 'p1', title: 'Weekly plan', status: 'draft', period: 'weekly', start_date: '2026-12-14', end_date: '2026-12-20', source: 'engine',
    created_at: '', activated_at: null, targets: { calories: 2000, protein_g: 90, carbs_g: 250, fat_g: 60, water_ml: 2500, method: 'mifflin_st_jeor', notes: [] },
    validation, days: [{ date: '2026-12-14', totals: { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }, meals }],
  };
}

describe('plan model', () => {
  it('reports readiness only when all meals are accepted and validation has no errors', () => {
    const ok = { valid: true, checked_at: '', issues: [{ severity: 'warning' as const, code: 'LOW_PROTEIN', message: '', meal_id: null, date: null }] };
    expect(planReadiness(plan([meal({ review_status: 'accepted' })], ok)).ready).toBe(true);
    expect(planReadiness(plan([meal({ review_status: 'accepted' }), meal({ id: 'm2' })], ok))).toMatchObject({ ready: false, pending: 1 });
    expect(planReadiness(plan([meal({ review_status: 'accepted' })], null)).ready).toBe(false);
    const bad = { valid: false, checked_at: '', issues: [{ severity: 'error' as const, code: 'RESTRICTION_VIOLATION', message: '', meal_id: 'm1', date: null }] };
    expect(planReadiness(plan([meal({ review_status: 'accepted' })], bad))).toMatchObject({ ready: false });
    expect(planReadiness(plan([meal({ review_status: 'rejected' })], ok))).toMatchObject({ rejected: 1, ready: false });
  });

  it('sums consumed macros from completed meals only', () => {
    const c = consumedFrom([meal({ status: 'completed' }), meal({ id: 'm2', status: 'skipped' }), meal({ id: 'm3', status: 'completed' })]);
    expect(c).toEqual({ calories: 1200, protein_g: 60, carbs_g: 160, fat_g: 30 });
  });

  it('finds the next planned meal', () => {
    const ms = [meal({ id: 'a', scheduled_time: '08:00' }), meal({ id: 'b', scheduled_time: '13:00', status: 'completed' }), meal({ id: 'c', scheduled_time: '19:00' })];
    expect(nextMeal(ms, true, '09:00')?.id).toBe('c');
    expect(nextMeal(ms, false, '23:00')?.id).toBe('a');
    expect(nextMeal(ms, true, '20:00')).toBeNull();
  });

  it('does date arithmetic on calendar dates', () => {
    expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01');
    expect(nextMonday('2026-12-11')).toBe('2026-12-14'); // Friday -> Monday
    expect(nextMonday('2026-12-14')).toBe('2026-12-21'); // Monday -> next Monday
  });

  it('labels custom slots by their label', () => {
    expect(slotLabel({ slot: 'custom', custom_label: 'Pre-workout' })).toBe('Pre-workout');
    expect(slotLabel({ slot: 'afternoon_snack', custom_label: null })).toBe('Afternoon snack');
  });
});
