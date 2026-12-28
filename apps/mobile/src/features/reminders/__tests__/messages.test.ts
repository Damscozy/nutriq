import * as Notifications from 'expo-notifications';

import { beforeSignOut, finishBeforeSignOut } from '@/core/domain/sign-out';
import { remindersApi } from '@/services/api/endpoints';

import { handleResponse, registerPushDevice, unregisterPushDevice } from '../data/datasources/notifications';
import { messageScreen } from '../domain/usecases/message-screen';

jest.mock('expo-speech', () => ({}));
jest.mock('expo-device', () => ({ isDevice: true }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { extra: { eas: { projectId: 'p' } } } } }));
jest.mock('expo-notifications', () => ({
  DEFAULT_ACTION_IDENTIFIER: 'default',
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: 'ExponentPushToken[a]' })),
  dismissNotificationAsync: jest.fn(async () => undefined),
}));
jest.mock('@/services/api/endpoints', () => ({ remindersApi: { registerDevice: jest.fn(async () => undefined), unregisterDevice: jest.fn(async () => undefined) } }));

it('opens the screen a message names, and Home for one it does not know', async () => {
  const handlers = { onEaten: jest.fn(), onOpenMeal: jest.fn(), onOpenHome: jest.fn(), onOpenMessage: jest.fn() };
  await handleResponse(handlers, {
    actionIdentifier: 'default',
    notification: { request: { identifier: 'x', content: { data: { kind: 'message', screen: 'plan' } } } },
  } as unknown as Notifications.NotificationResponse);
  expect(handlers.onOpenMessage).toHaveBeenCalledWith('plan');
  expect(messageScreen('plan')).toBe('/plan');
  expect(messageScreen('https://example.com')).toBe('/');
  expect(messageScreen('constructor')).toBe('/');
});

it('forgets the phone once, before sign-out', async () => {
  await unregisterPushDevice();
  expect(remindersApi.unregisterDevice).not.toHaveBeenCalled();
  await registerPushDevice();
  const off = beforeSignOut(unregisterPushDevice);
  await finishBeforeSignOut();
  await finishBeforeSignOut();
  off();
  expect(remindersApi.unregisterDevice).toHaveBeenCalledTimes(1);
  expect(remindersApi.unregisterDevice).toHaveBeenCalledWith('ExponentPushToken[a]');
});

it('does not wait long for a server that does not answer', async () => {
  const off = beforeSignOut(() => new Promise(() => undefined));
  await finishBeforeSignOut(10);
  off();
});
