/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
jest.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
});
jest.mock('@/services/api/endpoints', () => ({ analyticsApi: { send: jest.fn() } }));

import { analyticsApi } from '@/services/api/endpoints';
import { sanitize, track } from '../analytics';
import { flushAnalytics, pendingAnalytics, startBackendAnalytics, stopBackendAnalytics } from '../backendSink';

const send = (analyticsApi as unknown as { send: jest.Mock }).send;

beforeEach(() => {
  jest.useFakeTimers();
  send.mockReset();
  stopBackendAnalytics();
});
afterEach(() => {
  stopBackendAnalytics();
  jest.useRealTimers();
});

it('keeps only allow-listed identifier properties', () => {
  expect(
    sanitize({ screen: 'home', step: 3, has_results: true, source: 'jollof rice', ...({ weight_kg: 70, food_name: 'x' } as object) }),
  ).toEqual({ screen: 'home', step: 3, has_results: true });
  expect(sanitize({ step: 2.5 })).toEqual({});
});

it('batches events and sends them with ids and timestamps', async () => {
  send.mockResolvedValue({ accepted: 2, duplicates: 0, rejected: [], opted_out: false });
  startBackendAnalytics();
  track('screen_viewed', { screen: 'home' });
  track('food_searched', { has_results: false });
  expect(send).not.toHaveBeenCalled();
  await flushAnalytics();
  expect(send).toHaveBeenCalledTimes(1);
  const batch = send.mock.calls[0][0];
  expect(batch.map((e: { name: string }) => e.name)).toEqual(['screen_viewed', 'food_searched']);
  expect(batch[0]).toMatchObject({ properties: { screen: 'home' }, platform: expect.any(String), id: expect.any(String) });
  expect(pendingAnalytics()).toBe(0);
});

it('retries a failed batch once, then drops it', async () => {
  send.mockRejectedValue(new Error('offline'));
  startBackendAnalytics();
  track('app_opened');
  await flushAnalytics();
  expect(pendingAnalytics()).toBe(1);
  await flushAnalytics();
  expect(send).toHaveBeenCalledTimes(2);
  expect(pendingAnalytics()).toBe(0);
});

it('stops collecting and discards unsent events when stopped', () => {
  startBackendAnalytics();
  track('app_opened');
  stopBackendAnalytics();
  track('app_opened');
  expect(pendingAnalytics()).toBe(0);
});
