import { render, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';

jest.mock('expo-router', () => ({
  router: {
    canGoBack: jest.fn(),
    back: jest.fn(),
    replace: jest.fn(),
  },
}));

import { router } from 'expo-router';

import { AppThemeProvider } from '@/theme';
import { api } from '@/services/api/instance';
import { tokenManager } from '@/services/api/token-manager';
import { usePreferencesStore } from '@/stores/preferences-store';
import { confirm } from '@/components/ui/ConfirmSheet';
import { biometrics } from '../di';
import { startTokenRefresh, refreshDelay } from '../data/datasources/token-refresh';
import { Divider } from '../presentation/components/Divider';
import { enableBiometricSignIn, offerBiometricSignIn } from '../presentation/viewmodels/biometricSignIn';
import { goBack } from '../presentation/viewmodels/goBack';

jest.mock('@/components/ui/ConfirmSheet', () => ({
  confirm: jest.fn(),
}));

describe('auth UI & utils', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('Divider renders label', async () => {
    await render(
      <AppThemeProvider>
        <Divider label="or continue with" />
      </AppThemeProvider>,
    );
    expect(await screen.findByText('or continue with', { includeHiddenElements: true })).toBeTruthy();
  });

  it('goBack calls back when possible or replaces with fallback', () => {
    const backSpy = jest.spyOn(router, 'back').mockImplementation(() => {});
    const replaceSpy = jest.spyOn(router, 'replace').mockImplementation(() => {});

    jest.spyOn(router, 'canGoBack').mockReturnValue(true);
    goBack('/(tabs)');
    expect(backSpy).toHaveBeenCalledTimes(1);

    jest.spyOn(router, 'canGoBack').mockReturnValue(false);
    goBack('/(tabs)');
    expect(replaceSpy).toHaveBeenCalledWith('/(tabs)');
  });

  it('refreshDelay and startTokenRefresh schedule and clean up', async () => {
    expect(refreshDelay(undefined, 1000)).toBeNull();
    expect(refreshDelay('bad', 1000)).toBeNull();
    expect(refreshDelay(new Date(120_000).toISOString(), 0)).toBe(60_000);

    jest.useFakeTimers();
    const origState = AppState.currentState;
    Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
    jest.spyOn(tokenManager, 'get').mockReturnValue({
      access_token: 'a',
      refresh_token: 'r',
      access_expires_at: new Date(Date.now() + 70_000).toISOString(),
      refresh_expires_at: '',
    });
    const refreshSpy = jest.spyOn(api, 'refreshTokens').mockResolvedValue(true);
    let appCb: ((s: string) => void) | undefined;
    const remove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, cb) => {
      appCb = cb as typeof appCb;
      return { remove };
    });

    const stop = startTokenRefresh();
    await jest.advanceTimersByTimeAsync(11_000);
    expect(refreshSpy).toHaveBeenCalled();

    appCb?.('background');
    appCb?.('active');
    stop();
    expect(remove).toHaveBeenCalled();
    Object.defineProperty(AppState, 'currentState', { configurable: true, value: origState });
  });

  it('enableBiometricSignIn and offerBiometricSignIn work', async () => {
    const user = { id: 'u-bio-1' } as never;
    usePreferencesStore.getState().setSecurity({ biometricUserId: null, biometricOfferedTo: null });
    jest.spyOn(biometrics, 'confirm').mockResolvedValue(true);
    jest.spyOn(biometrics, 'label').mockResolvedValue('Face ID');

    jest.useFakeTimers();
    const offerPromise = offerBiometricSignIn(user);
    await jest.advanceTimersByTimeAsync(800);
    await offerPromise;

    expect(confirm).toHaveBeenCalled();
    const arg = (confirm as jest.Mock).mock.calls[0][0];
    await arg.onConfirm();
    expect(usePreferencesStore.getState().biometricUserId).toBe('u-bio-1');

    await enableBiometricSignIn({ id: 'u-bio-2' } as never);
    expect(usePreferencesStore.getState().biometricUserId).toBe('u-bio-2');
  });
});
