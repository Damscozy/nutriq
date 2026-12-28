import * as Updates from 'expo-updates';

import { updateUseCases } from '../di';

jest.mock('expo-updates', () => ({ isEnabled: true, checkForUpdateAsync: jest.fn(), fetchUpdateAsync: jest.fn() }));

const check = Updates.checkForUpdateAsync as jest.Mock;
const fetchUpdate = Updates.fetchUpdateAsync as jest.Mock;
const dev = __DEV__;
const setDev = (v: boolean) => Object.assign(globalThis, { __DEV__: v });

beforeEach(() => setDev(false));
afterEach(() => {
  setDev(dev);
  jest.clearAllMocks();
});

it('downloads a new version, and only when there is one', async () => {
  check.mockResolvedValue({ isAvailable: false });
  expect(await updateUseCases.check()).toBe('current');
  expect(fetchUpdate).not.toHaveBeenCalled();

  check.mockResolvedValue({ isAvailable: true });
  fetchUpdate.mockResolvedValue({ isNew: true });
  expect(await updateUseCases.check()).toBe('ready');
});

it('counts going back to the installed version as an update', async () => {
  check.mockResolvedValue({ isAvailable: true });
  fetchUpdate.mockResolvedValue({ isNew: false, isRollBackToEmbedded: true });
  expect(await updateUseCases.check()).toBe('ready');
});

it('reports a failed check, and never checks in development', async () => {
  check.mockRejectedValue(new Error('offline'));
  expect(await updateUseCases.check()).toBe('failed');
  setDev(true);
  expect(await updateUseCases.check()).toBe('unsupported');
});
