import { onlineManager, QueryClient } from '@tanstack/react-query';

import { ApiError } from '@/services/api/errors';
import { hydrationApi, mealsApi, progressApi } from '@/services/api/endpoints';
import type { Meal } from '@/types/api';

import { flushOutbox, mapMeals, pendingWaterMl, pendingWeights, queueMealAction, queueWater, queueWeight, startOutbox, useOutboxStore } from '../outbox';

jest.mock('@/services/api/endpoints', () => ({
  mealsApi: { complete: jest.fn(), skip: jest.fn(), reset: jest.fn() },
  hydrationApi: { addEntry: jest.fn() },
  progressApi: { addWeight: jest.fn() },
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

  it('settles after a tap while the cache listener is running, also when the action is undone', () => {
    onlineManager.setOnline(false);
    const qc = client();
    const stop = startOutbox(qc);
    const lunch = () => qc.getQueryData<{ meals: Meal[] }>(['dashboard', '2026-12-14'])?.meals[0];
    queueMealAction(qc, 'm1', 'complete');
    expect(lunch()?.status).toBe('completed');
    queueMealAction(qc, 'm1', 'reset');
    expect(lunch()?.status).toBe('planned');
    // Fresh data from the server still shows the queued change.
    qc.setQueryData(['dashboard', '2026-12-14'], { meals: [{ ...base, status: 'completed' }], next_meal: null });
    expect(lunch()?.status).toBe('planned');
    stop();
    onlineManager.setOnline(true);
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

  it('queues water and weight logs offline and sends them in order', async () => {
    onlineManager.setOnline(false);
    const qc = client();
    const invalidate = jest.spyOn(qc, 'invalidateQueries');
    const noon = new Date(2026, 11, 14, 12, 0);
    queueWater(qc, 250, noon);
    queueWater(qc, 500, noon);
    queueWeight(qc, 70.4, noon, '  morning ');
    const items = useOutboxStore.getState().items;
    expect(pendingWaterMl(items, '2026-12-14')).toBe(750);
    expect(pendingWaterMl(items, '2026-12-15')).toBe(0);
    expect(pendingWeights(items)).toEqual([expect.objectContaining({ weight_kg: 70.4, note: 'morning' })]);

    onlineManager.setOnline(true);
    const order: string[] = [];
    (hydrationApi.addEntry as jest.Mock).mockImplementation(async (b: { amount_ml: number }) => order.push(`water ${b.amount_ml}`));
    (progressApi.addWeight as jest.Mock).mockImplementation(async (b: { weight_kg: number }) => order.push(`weight ${b.weight_kg}`));
    await flushOutbox(qc);
    expect(order).toEqual(['water 250', 'water 500', 'weight 70.4']);
    expect(hydrationApi.addEntry).toHaveBeenCalledWith({ client_id: expect.any(String), amount_ml: 250, logged_at: noon.toISOString() });
    expect(useOutboxStore.getState().items).toHaveLength(0);
    const keys = invalidate.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
    expect(keys).toEqual(expect.arrayContaining(['["hydration"]', '["progress"]', '["profile"]', '["dashboard"]']));
    expect(keys).not.toContain('["meals"]');
  });
});

