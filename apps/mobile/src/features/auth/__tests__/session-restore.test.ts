/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { ApiError } from '@/core/domain/errors';
import type { User } from '@/types/api';

jest.mock('@/services/api/endpoints', () => ({
  accountApi: { me: jest.fn() },
  authApi: { logout: jest.fn(async () => undefined), logoutAll: jest.fn(async () => undefined), refresh: jest.fn() },
}));

import { accountApi, authApi } from '@/services/api/endpoints';
import { writeJSON } from '@/services/storage/async';
import { savedLoginStorage } from '@/services/storage/secure-tokens';
import { usePreferencesStore } from '@/stores/preferences-store';
import { tokenManager } from '@/services/api/token-manager';
import { refreshDelay } from '../data/datasources/token-refresh';
import { useSessionStore } from '../presentation/state/session-store';

const me = accountApi.me as jest.Mock;
const tokens = { access_token: 'a', refresh_token: 'r', access_expires_at: '2030-01-01T00:00:00Z', refresh_expires_at: '2030-01-01T00:00:00Z' };
const user: User = {
  id: 'u1',
  email: 'ada@example.com',
  email_verified: true,
  email_verified_at: '2026-01-01T00:00:00Z',
  full_name: 'Ada Obi',
  first_name: 'Ada',
  status: 'active',
  has_password: true,
  onboarding_completed: true,
  created_at: '2026-01-01T00:00:00Z',
};

beforeEach(async () => {
  jest.clearAllMocks();
  await tokenManager.clear();
  useSessionStore.setState({ status: 'restoring', user: null, unconfirmed: false });
});

describe('session restore', () => {
  it('signs out when no tokens are stored', async () => {
    await useSessionStore.getState().restore();
    expect(useSessionStore.getState().status).toBe('signedOut');
    expect(me).not.toHaveBeenCalled();
  });

  it('restores a stored session after the server confirms it', async () => {
    await tokenManager.setTokens(tokens);
    me.mockResolvedValueOnce(user);
    await useSessionStore.getState().restore();
    expect(useSessionStore.getState()).toMatchObject({ status: 'signedIn', user: { id: 'u1' }, unconfirmed: false });
  });

  it('clears an expired session (refresh rejected) and asks the user to sign in', async () => {
    await tokenManager.setTokens(tokens);
    me.mockRejectedValueOnce(new ApiError({ code: 'TOKEN_EXPIRED', status: 401 }));
    await useSessionStore.getState().restore();
    expect(useSessionStore.getState().status).toBe('signedOut');
    expect(tokenManager.get()).toBeNull();
  });

  it('keeps the cached user when offline at launch', async () => {
    await tokenManager.setTokens(tokens);
    await writeJSON('nutriq.session.user', user);
    me.mockRejectedValueOnce(new ApiError({ code: 'NETWORK_ERROR', status: 0 }));
    await useSessionStore.getState().restore();
    expect(useSessionStore.getState()).toMatchObject({ status: 'signedIn', unconfirmed: true });
  });

  it('treats a suspended account as signed out', async () => {
    await tokenManager.setTokens(tokens);
    me.mockResolvedValueOnce({ ...user, status: 'suspended' });
    await useSessionStore.getState().restore();
    expect(useSessionStore.getState().status).toBe('signedOut');
  });

  it('signs out of every device through logout-all', async () => {
    await useSessionStore.getState().signIn({ user, tokens, new_user: false });
    await useSessionStore.getState().signOut({ everywhere: true });
    expect(authApi.logoutAll).toHaveBeenCalled();
    expect(authApi.logout).not.toHaveBeenCalled();
    expect(useSessionStore.getState().status).toBe('signedOut');
    expect(tokenManager.get()).toBeNull();
  });

  it('keeps the session when logout-all cannot reach the server', async () => {
    await useSessionStore.getState().signIn({ user, tokens, new_user: false });
    (authApi.logoutAll as jest.Mock).mockRejectedValueOnce(new ApiError({ code: 'NETWORK_ERROR', status: 0 }));
    await expect(useSessionStore.getState().signOut({ everywhere: true })).rejects.toBeInstanceOf(ApiError);
    expect(useSessionStore.getState().status).toBe('signedIn');
  });

  it('keeps the session when the server is having trouble at launch', async () => {
    await tokenManager.setTokens(tokens);
    await writeJSON('nutriq.session.user', user);
    me.mockRejectedValueOnce(new ApiError({ code: 'SERVICE_UNAVAILABLE', status: 503 }));
    await useSessionStore.getState().restore();
    expect(useSessionStore.getState().status).toBe('signedIn');
    expect(tokenManager.get()).not.toBeNull();
  });
});

describe('biometric sign-in', () => {
  const signIn = () => useSessionStore.getState().signIn({ user, tokens, new_user: false });
  const saved = () => savedLoginStorage.load();
  beforeEach(async () => {
    await savedLoginStorage.clear();
    usePreferencesStore.getState().setSecurity({ biometricUserId: 'u1' });
  });

  it('keeps the session after sign-out only for the user who turned it on', async () => {
    usePreferencesStore.getState().setSecurity({ biometricUserId: 'someone-else' });
    await signIn();
    await useSessionStore.getState().signOut();
    expect(authApi.logout).toHaveBeenCalledWith('r');
    expect(await saved()).toBeNull();
  });

  it('signs back in with the kept session, then forgets it', async () => {
    await signIn();
    await useSessionStore.getState().signOut();
    expect(authApi.logout).not.toHaveBeenCalled();
    expect(tokenManager.get()).toBeNull();
    (authApi.refresh as jest.Mock).mockResolvedValueOnce({ ...tokens, refresh_token: 'r2' });
    me.mockResolvedValueOnce(user);
    await useSessionStore.getState().signInWithSavedLogin();
    expect(authApi.refresh).toHaveBeenCalledWith('r');
    expect(useSessionStore.getState().status).toBe('signedIn');
    expect(tokenManager.getRefreshToken()).toBe('r2');
    expect(await saved()).toBeNull();
  });

  it('forgets a session the server ended, but keeps it when offline', async () => {
    await signIn();
    await useSessionStore.getState().signOut();
    (authApi.refresh as jest.Mock).mockRejectedValueOnce(new ApiError({ code: 'NETWORK_ERROR', status: 0 }));
    await expect(useSessionStore.getState().signInWithSavedLogin()).rejects.toBeInstanceOf(ApiError);
    expect(await saved()).not.toBeNull();
    (authApi.refresh as jest.Mock).mockRejectedValueOnce(new ApiError({ code: 'UNAUTHENTICATED', status: 401 }));
    await expect(useSessionStore.getState().signInWithSavedLogin()).rejects.toBeInstanceOf(ApiError);
    expect(await saved()).toBeNull();
  });

  it('keeps nothing after signing out everywhere or deleting the account', async () => {
    await signIn();
    await useSessionStore.getState().signOut({ everywhere: true });
    expect(await saved()).toBeNull();
    await signIn();
    await useSessionStore.getState().signOut({ remote: false });
    expect(await saved()).toBeNull();
  });
});

describe('refreshDelay', () => {
  const now = Date.parse('2026-12-27T10:00:00Z');
  it('refreshes a minute before the token ends, at once when late, and never without a date', () => {
    expect(refreshDelay('2026-12-27T10:15:00Z', now)).toBe(14 * 60_000);
    expect(refreshDelay('2026-12-27T09:00:00Z', now)).toBe(0);
    expect(refreshDelay('', now)).toBeNull();
  });
});
