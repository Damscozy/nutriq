import { create } from 'zustand';

import { accountApi, authApi } from '@/services/api/endpoints';
import { ApiError } from '@/core/domain/errors';
import { setSessionExpiredHandler } from '@/services/api/instance';
import { tokenManager } from '@/services/api/token-manager';
import { savedLoginStorage } from '@/services/storage/secure-tokens';
import { readJSON, removeKey, writeJSON } from '@/services/storage/async';
import { usePreferencesStore } from '@/stores/preferences-store';
import type { AuthResponse, User } from '@/types/api';
import { signOutOfGoogle } from '../../data/datasources/google';

export type SessionStatus = 'restoring' | 'signedOut' | 'signedIn';

interface SessionState {
  status: SessionStatus;
  user: User | null;
  /** True when we restored a session while offline and could not confirm it with the server. */
  unconfirmed: boolean;
  restore: () => Promise<void>;
  signIn: (res: AuthResponse) => Promise<void>;
  /** Signs in with the session kept by the last sign-out. Call it only after a biometric check. */
  signInWithSavedLogin: () => Promise<void>;
  setUser: (user: User) => void;
  /** remote=false skips the server call (session already invalid); everywhere=true revokes every device's session. */
  signOut: (opts?: { remote?: boolean; everywhere?: boolean }) => Promise<void>;
}

/** Listeners (e.g. the query client) clear user-scoped caches on sign-out. */
const signOutListeners = new Set<() => void>();
export function onSignOut(l: () => void): () => void {
  signOutListeners.add(l);
  return () => signOutListeners.delete(l);
}

const USER_CACHE_KEY = 'nutriq.session.user';

export const useSessionStore = create<SessionState>((set, get) => ({
  status: 'restoring',
  user: null,
  unconfirmed: false,

  async restore() {
    const tokens = await tokenManager.restore();
    if (!tokens) {
      set({ status: 'signedOut', user: null });
      return;
    }
    try {
      const user = await accountApi.me();
      if (user.status !== 'active') throw new ApiError({ code: 'ACCOUNT_DISABLED', status: 403 });
      set({ status: 'signedIn', user, unconfirmed: false });
    } catch (e) {
      if (e instanceof ApiError && (e.isNetwork || e.status >= 500 || e.status === 429)) {
        // Offline launch, or the server is having trouble: keep the session so cached plans stay available (ADR-005).
        const cached = await readJSON<User>(USER_CACHE_KEY);
        if (cached) {
          set({ status: 'signedIn', user: cached, unconfirmed: true });
          return;
        }
      }
      await tokenManager.clear();
      set({ status: 'signedOut', user: null });
    }
  },

  async signIn(res) {
    await tokenManager.setTokens(res.tokens);
    await savedLoginStorage.clear();
    set({ status: 'signedIn', user: res.user, unconfirmed: false });
  },

  async signInWithSavedLogin() {
    const saved = await savedLoginStorage.load();
    if (!saved) throw new ApiError({ code: 'UNAUTHENTICATED', status: 401 });
    try {
      const tokens = await authApi.refresh(saved.refresh_token);
      // The old token is used up, so keep the new one at once: closing the app here must not lose the login.
      await savedLoginStorage.save({ ...saved, refresh_token: tokens.refresh_token });
      await tokenManager.setTokens(tokens);
      const user = await accountApi.me();
      await get().signIn({ user, tokens: tokenManager.get() ?? tokens, new_user: false });
    } catch (e) {
      await tokenManager.clear();
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) await savedLoginStorage.clear();
      throw e;
    }
  },

  setUser(user) {
    set({ user });
  },

  async signOut(opts) {
    const refresh = tokenManager.getRefreshToken();
    const user = get().user;
    const keep = !opts && !!user && usePreferencesStore.getState().biometricUserId === user.id;
    if (opts?.everywhere) {
      // Must reach the server: otherwise other devices stay signed in, so the caller sees the error.
      await authApi.logoutAll();
    } else if (keep && refresh) {
      await savedLoginStorage.save({ refresh_token: refresh, first_name: user.first_name });
    } else if (opts?.remote !== false && refresh) {
      // Best effort: the session is revoked server-side when reachable.
      await authApi.logout(refresh).catch(() => undefined);
    }
    await tokenManager.clear();
    await signOutOfGoogle();
    signOutListeners.forEach((l) => l());
    if (get().status !== 'signedOut') set({ status: 'signedOut', user: null, unconfirmed: false });
  },
}));

// Persist the last known user (non-sensitive profile summary) for offline launches.
useSessionStore.subscribe((s, prev) => {
  if (s.user && s.user !== prev.user) {
    void writeJSON(USER_CACHE_KEY, s.user);
  }
  if (!s.user && prev.user) {
    void removeKey(USER_CACHE_KEY);
  }
});

setSessionExpiredHandler(() => {
  void useSessionStore.getState().signOut({ remote: false });
});

/** Where the user belongs right now. Pure so it can be unit-tested. */
export type SessionRoute = 'restoring' | 'auth' | 'verify-email' | 'onboarding' | 'app';
export function routeFor(status: SessionStatus, user: User | null): SessionRoute {
  if (status === 'restoring') return 'restoring';
  if (status === 'signedOut' || !user) return 'auth';
  if (!user.email_verified) return 'verify-email';
  if (!user.onboarding_completed) return 'onboarding';
  return 'app';
}
