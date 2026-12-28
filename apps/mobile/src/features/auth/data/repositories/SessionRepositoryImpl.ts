import { accountApi, authApi } from '@/services/api/endpoints';
import { setSessionExpiredHandler } from '@/services/api/instance';
import { tokenManager } from '@/services/api/token-manager';
import { readJSON, removeKey, writeJSON } from '@/services/storage/async';
import { savedLoginStorage } from '@/services/storage/secure-tokens';
import type { User } from '@/types/api';

import type { SessionRepository } from '../../domain/repositories/SessionRepository';
import { signOutOfGoogle } from '../datasources/google';
import { startTokenRefresh } from '../datasources/token-refresh';

const USER_CACHE_KEY = 'nutriq.session.user';

export const sessionRepository: SessionRepository = {
  restoreTokens: async () => !!(await tokenManager.restore()),
  tokens: () => tokenManager.get(),
  setTokens: async (tokens) => {
    await tokenManager.setTokens(tokens);
  },
  clearTokens: async () => {
    await tokenManager.clear();
  },
  me: () => accountApi.me(),
  refresh: (refreshToken) => authApi.refresh(refreshToken),
  revoke: async (refreshToken) => {
    await authApi.logout(refreshToken);
  },
  revokeAll: async () => {
    await authApi.logoutAll();
  },
  signOutOfGoogle,
  loadSavedLogin: () => savedLoginStorage.load(),
  saveLogin: (login) => savedLoginStorage.save(login),
  clearSavedLogin: () => savedLoginStorage.clear(),
  cachedUser: () => readJSON<User>(USER_CACHE_KEY),
  cacheUser: async (user) => {
    await (user ? writeJSON(USER_CACHE_KEY, user) : removeKey(USER_CACHE_KEY));
  },
  keepFresh: startTokenRefresh,
  onExpired: setSessionExpiredHandler,
};
