import NetInfo from '@react-native-community/netinfo';
import { dehydrate, focusManager, onlineManager } from '@tanstack/react-query';
import { AppState } from 'react-native';

import { ApiError } from '@/core/domain/errors';
import { announceSignOut } from '@/core/domain/sign-out';
import { expireSession, setSessionExpiredHandler } from '@/services/api/instance';
import { tokenManager } from '@/services/api/token-manager';
import { AsyncStorage, StorageKeys } from '@/services/storage/async';
import { persistOptions, queryClient, queryKeys, startQueryEnvironment } from '../client';

describe('queryClient & environment', () => {
  it('does not try again after the API client gave up on a busy server', () => {
    const retry = queryClient.getDefaultOptions().queries?.retry as (count: number, err: unknown) => boolean;
    expect(retry(0, new ApiError({ status: 404, code: 'NOT_FOUND', message: 'missing' }))).toBe(false);
    expect(retry(0, new ApiError({ status: 500, code: 'INTERNAL', message: 'boom' }))).toBe(true);
    expect(retry(1, new ApiError({ status: 500, code: 'INTERNAL', message: 'boom' }))).toBe(false);
    expect(retry(0, new ApiError({ status: 503, code: 'INTERNAL' }))).toBe(false);
    expect(retry(0, new ApiError({ status: 0, code: 'TIMEOUT' }))).toBe(false);
    expect(retry(0, new ApiError({ status: 0, code: 'OFFLINE' }))).toBe(true);
    expect(retry(2, new Error('network'))).toBe(false);
  });

  it('wires NetInfo, AppState, and sign-out cleanup and unsubscribes cleanly', async () => {
    let netCb: ((s: { isConnected: boolean | null; isInternetReachable: boolean | null }) => void) | undefined;
    const netUnsub = jest.fn();
    jest.spyOn(NetInfo, 'addEventListener').mockImplementation((cb) => {
      netCb = cb as typeof netCb;
      return netUnsub;
    });

    let appCb: ((s: string) => void) | undefined;
    const appRemove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, cb) => {
      appCb = cb as typeof appCb;
      return { remove: appRemove };
    });

    const setOnlineSpy = jest.spyOn(onlineManager, 'setOnline');
    const setFocusedSpy = jest.spyOn(focusManager, 'setFocused');
    const clearSpy = jest.spyOn(queryClient, 'clear');
    const removeSpy = jest.spyOn(AsyncStorage, 'removeItem');

    const stop = startQueryEnvironment();
    netCb?.({ isConnected: false, isInternetReachable: false });
    expect(setOnlineSpy).toHaveBeenCalledWith(false);

    appCb?.('active');
    expect(setFocusedSpy).toHaveBeenCalledWith(true);

    announceSignOut();
    expect(clearSpy).toHaveBeenCalled();
    expect(removeSpy).toHaveBeenCalledWith(StorageKeys.queryCache);
    expect(removeSpy).toHaveBeenCalledWith(StorageKeys.recentlyViewedFoods);

    stop();
    expect(netUnsub).toHaveBeenCalled();
    expect(appRemove).toHaveBeenCalled();
  });

  it('saves plans and foods to the device, but no food lists or searches', () => {
    queryClient.setQueryData(queryKeys.activePlan, { id: 'p1' });
    queryClient.setQueryData(queryKeys.food('f1'), { id: 'f1' });
    queryClient.setQueryData(queryKeys.foods({ q: 'rice', mode: 'search' }), { pages: [], pageParams: [] });
    const saved = dehydrate(queryClient, persistOptions.dehydrateOptions).queries.map((q) => q.queryKey);
    queryClient.clear();
    expect(saved).toEqual([queryKeys.activePlan, queryKeys.food('f1')]);
  });

  it('builds deterministic query keys', () => {
    expect(queryKeys.foods({ q: 'rice' })).toEqual(['foods', { q: 'rice' }]);
    expect(queryKeys.plans()).toEqual(['mealPlans', 'list', 'all']);
    expect(queryKeys.plans('active')).toEqual(['mealPlans', 'list', 'active']);
    expect(queryKeys.dashboard('2026-12-28')).toEqual(['dashboard', '2026-12-28']);
    expect(queryKeys.householdFoodCheck('f1')).toEqual(['household', 'check', 'f1']);
  });
});

describe('api instance & tokenManager', () => {
  it('calls registered sessionExpiredHandler', () => {
    const handler = jest.fn();
    setSessionExpiredHandler(handler);
    expireSession();
    expect(handler).toHaveBeenCalledTimes(1);
    setSessionExpiredHandler(null);
    expireSession();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('sets, subscribes, restores, and clears tokens', async () => {
    const listener = jest.fn();
    const unsub = tokenManager.subscribe(listener);
    const tokens = { access_token: 'acc', refresh_token: 'ref', access_expires_at: '', refresh_expires_at: '' };

    await tokenManager.setTokens(tokens);
    expect(tokenManager.get()).toEqual(tokens);
    expect(tokenManager.getAccessToken()).toBe('acc');
    expect(tokenManager.getRefreshToken()).toBe('ref');
    expect(listener).toHaveBeenCalledWith(tokens);

    await tokenManager.clear();
    expect(tokenManager.get()).toBeNull();
    expect(tokenManager.getAccessToken()).toBeNull();
    expect(listener).toHaveBeenCalledWith(null);

    unsub();
    expect(await tokenManager.restore()).toBeNull();
  });
});
