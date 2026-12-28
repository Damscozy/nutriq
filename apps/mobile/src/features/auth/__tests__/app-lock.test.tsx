import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as ScreenCapture from 'expo-screen-capture';
import { Text } from 'react-native';

import { usePreferencesStore } from '@/stores/preferences-store';
import type { User } from '@/types/api';
import { AppLock } from '../presentation/components/AppLock';
import { useSessionStore } from '../presentation/state/session-store';

const ask = LocalAuthentication.authenticateAsync as jest.Mock;

const open = async (biometricUserId: string) => {
  useSessionStore.setState({ status: 'signedIn', user: { id: 'u1', first_name: 'Ada' } as User });
  usePreferencesStore.getState().setSecurity({ biometricUserId, appLock: true });
  await render(
    <AppLock>
      <Text>my meals</Text>
    </AppLock>,
  );
};

it('stays locked after a failed check and opens after a good one', async () => {
  ask.mockResolvedValueOnce({ success: false, error: 'user_cancel' });
  await open('u1');
  await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
  expect(screen.getByLabelText('Welcome back, Ada')).toBeTruthy();
  ask.mockResolvedValueOnce({ success: true });
  await fireEvent.press(screen.getByText('Unlock'));
  await waitFor(() => expect(screen.queryByText('Unlock')).toBeNull());
  expect(screen.getByText('my meals')).toBeTruthy();
});

it('does not lock an account that did not turn it on', async () => {
  const protect = ScreenCapture.enableAppSwitcherProtectionAsync as jest.Mock;
  protect.mockClear();
  await open('someone-else');
  expect(screen.queryByText('Unlock')).toBeNull();
  expect(protect).not.toHaveBeenCalled();
});

it('hides the app in the recent apps list while the lock is on', async () => {
  const protect = ScreenCapture.enableAppSwitcherProtectionAsync as jest.Mock;
  const show = ScreenCapture.disableAppSwitcherProtectionAsync as jest.Mock;
  protect.mockClear();
  await open('u1');
  expect(protect).toHaveBeenCalledTimes(1);
  show.mockClear();
  await act(() => usePreferencesStore.getState().setSecurity({ appLock: false }));
  expect(show).toHaveBeenCalledTimes(1);
});
