import { onlineManager, QueryClient } from '@tanstack/react-query';

import { ApiError } from '@/services/api/errors';
import { mealsApi } from '@/services/api/endpoints';
import type { Meal } from '@/types/api';

import { flushOutbox, mapMeals, queueMealAction, useOutboxStore } from '../outbox';

jest.mock('@/services/api/endpoints', () => ({
  mealsApi: { complete: jest.fn(), skip: jest.fn(), reset: jest.fn() },
}));

const base: Meal = {
  id: 'm1', plan_id: 'p1', date: '2026-12-14', slot: 'lunch', custom_label: null, scheduled_time: '13:00', name: 'Rice',
  description: '', image_url: null, instructions: [], prep_minutes: null, items: [],
  totals: { calories: 600, protein_g: 30, carbs_g: 80, fat_g: 15 }, estimated_cost: null, currency: 'NGN',
  status: 'planned', completed_at: null, review_status: 'accepted', recommendation_reason: null, is_favourite: false, updated_at: '',
};

const api = mealsApi as jest.Mocked<typeof mealsApi>;

function client() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  qc.setQueryData(['dashboard', '2026-12-14'], { meals: [base, { ...base, id: 'm2' }], next_meal: base });
  return qc;
}

beforeEach(() => {
  useOutboxStore.getState().reset();
  jest.clearAllMocks();
});

describe('outbox', () => {
  it('maps meals anywhere in cached data without touching other meals', () => {
    const data = { meals: [base, { ...base, id: 'm2' }], next_meal: base, plan: { days: [{ meals: [base] }] } };
    const out = mapMeals(data, 'm1', (m) => ({ ...m, status: 'completed' }));
    expect(out.meals[0]?.status).toBe('completed');
    expect(out.meals[1]?.status).toBe('planned');
    expect(out.next_meal.status).toBe('completed');
    expect(out.plan.days[0]?.meals[0]?.status).toBe('completed');
    expect(mapMeals(data, 'zzz', (m) => m)).toBe(data);
  });

  it('applies actions optimistically and keeps them queued while offline', async () => {
    onlineManager.setOnline(false);
    const qc = client();
    queueMealAction(qc, 'm1', 'complete', new Date('2026-12-14T12:00:00Z'));
    const dash = qc.getQueryData<{ meals: Meal[] }>(['dashboard', '2026-12-14']);
    expect(dash?.meals[0]?.status).toBe('completed');
    expect(useOutboxStore.getState().items).toHaveLength(1);
    expect(api.complete).not.toHaveBeenCalled();

    onlineManager.setOnline(true);
    api.complete.mockResolvedValueOnce({ ...base, status: 'completed', completed_at: '2026-12-14T12:00:00Z' });
    await flushOutbox(qc);
    expect(api.complete).toHaveBeenCalledWith('m1', { client_id: expect.any(String), occurred_at: '2026-12-14T12:00:00.000Z' });
    expect(useOutboxStore.getState().items).toHaveLength(0);
  });

  it('keeps items on transient failures and drops permanent rejections', async () => {
    onlineManager.setOnline(false);
    const qc = client();
    queueMealAction(qc, 'm1', 'complete');
    queueMealAction(qc, 'm2', 'skip');
    onlineManager.setOnline(true);

    api.complete.mockRejectedValueOnce(new ApiError({ code: 'NETWORK_ERROR', status: 0, message: 'offline' }));
    await flushOutbox(qc);
    expect(useOutboxStore.getState().items).toHaveLength(2);
    expect(useOutboxStore.getState().items[0]?.attempts).toBe(1);

    api.complete.mockRejectedValueOnce(new ApiError({ code: 'CONFLICT', status: 409, message: 'Only meals in your active plan can be tracked.' }));
    api.skip.mockResolvedValueOnce({ ...base, id: 'm2', status: 'skipped' });
    await flushOutbox(qc);
    expect(useOutboxStore.getState().items).toHaveLength(0);
    expect(useOutboxStore.getState().rejected).toHaveLength(1);
    expect(api.skip).toHaveBeenCalledTimes(1);
  });
});
