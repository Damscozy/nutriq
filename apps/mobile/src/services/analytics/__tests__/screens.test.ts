/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
jest.mock('expo-crypto', () => ({ randomUUID: () => String(Math.random()) }));
jest.mock('@/services/api/endpoints', () => ({ analyticsApi: { send: jest.fn().mockResolvedValue({}) } }));

import { AppState } from 'react-native';

import { analyticsApi } from '@/services/api/endpoints';
import { setAnalyticsSink } from '../analytics';
import { flushAnalytics, startBackendAnalytics, stopBackendAnalytics } from '../backendSink';
import { noScreenOpen, screenName, screenOpened, screenStillOpen } from '../screens';

it('names screens by place, never by what they show', () => {
  expect(screenName(['foods', '[id]'])).toBe('foods.id');
  expect(screenName(['foods', 'category', '[slug]'])).toBe('foods.category.slug');
  expect(screenName(['(tabs)'])).toBe('home');
  expect(screenName(['(tabs)', 'plan'])).toBe('plan');
  expect(screenName(['foods'])).toBe('foods');
  expect(screenName(['+not-found'])).toBe('not-found');
});

it('reports a screen once, and again when collection starts', () => {
  const seen: unknown[] = [];
  screenOpened('plan'); // before collection starts: nothing is kept
  setAnalyticsSink((event, props) => seen.push([event, props]));
  screenStillOpen();
  screenOpened('plan');
  screenOpened('onboarding', 2);
  screenOpened('onboarding', 3);
  expect(seen).toEqual([
    ['screen_viewed', { screen: 'plan' }],
    ['screen_viewed', { screen: 'onboarding', step: 2 }],
    ['screen_viewed', { screen: 'onboarding', step: 3 }],
  ]);
  noScreenOpen(); // signed out
  screenStillOpen();
  expect(seen).toHaveLength(3);
  setAnalyticsSink(null);
});

it('says when the person leaves and comes back', async () => {
  let change: (s: string) => void = () => {};
  const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, fn: (s: string) => void) => {
    change = fn;
    return { remove: () => {} };
  }) as never);
  startBackendAnalytics();
  screenOpened('foods');
  change('background');
  change('active');
  change('inactive'); // the notification shade, not leaving
  change('active');
  await flushAnalytics();
  await flushAnalytics();
  const names = (analyticsApi.send as jest.Mock).mock.calls.flatMap(([b]) => b.map((e: { name: string }) => e.name));
  expect(names).toEqual(['screen_viewed', 'app_left', 'screen_viewed']);
  stopBackendAnalytics();
  spy.mockRestore();
});
