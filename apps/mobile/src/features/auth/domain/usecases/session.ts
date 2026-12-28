import { ApiError } from '@/core/domain/errors';
import type { AuthResponse, User } from '@/types/api';

import type { SessionRepository } from '../repositories/SessionRepository';

export interface SignOutOptions {
  /** False skips the server call, because the session is already invalid. */
  remote?: boolean;
  /** Ends the session on every device. */
  everywhere?: boolean;
}

export function createSessionUseCases(repo: SessionRepository) {
  return {
    /** Who is signed in, or null. `unconfirmed`: the server could not be reached, so this is the last known user. */
    async restore(): Promise<{ user: User; unconfirmed: boolean } | null> {
      if (!(await repo.restoreTokens())) return null;
      try {
        const user = await repo.me();
        if (user.status !== 'active') throw new ApiError({ code: 'ACCOUNT_DISABLED', status: 403 });
        return { user, unconfirmed: false };
      } catch (e) {
        if (e instanceof ApiError && (e.isNetwork || e.status >= 500 || e.status === 429)) {
          // Offline launch, or the server is having trouble: keep the session so cached plans stay available (ADR-005).
          const cached = await repo.cachedUser();
          if (cached) return { user: cached, unconfirmed: true };
        }
        await repo.clearTokens();
        return null;
      }
    },

    async signIn(res: AuthResponse): Promise<User> {
      await repo.setTokens(res.tokens);
      await repo.clearSavedLogin();
      return res.user;
    },

    /** Signs in with the session kept by the last sign-out. Call it only after a biometric check. */
    async signInWithSavedLogin(): Promise<User> {
      const saved = await repo.loadSavedLogin();
      if (!saved) throw new ApiError({ code: 'UNAUTHENTICATED', status: 401 });
      try {
        const tokens = await repo.refresh(saved.refresh_token);
        // The old token is used up, so keep the new one at once: closing the app here must not lose the login.
        await repo.saveLogin({ ...saved, refresh_token: tokens.refresh_token });
        await repo.setTokens(tokens);
        const user = await repo.me();
        await repo.clearSavedLogin();
        return user;
      } catch (e) {
        await repo.clearTokens();
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) await repo.clearSavedLogin();
        throw e;
      }
    },

    /** Ends the session here. `keepFor` keeps the login on this phone for that person's biometric sign-in. */
    async signOut({ remote = true, everywhere = false }: SignOutOptions, keepFor: User | null): Promise<void> {
      const refresh = repo.tokens()?.refresh_token;
      if (everywhere) {
        // Must reach the server: otherwise other devices stay signed in, so the caller sees the error.
        await repo.revokeAll();
      } else if (keepFor && refresh) {
        await repo.saveLogin({ refresh_token: refresh, first_name: keepFor.first_name });
      } else if (remote && refresh) {
        // Best effort: the session is revoked server-side when reachable.
        await repo.revoke(refresh).catch(() => undefined);
      }
      await repo.clearTokens();
      await repo.signOutOfGoogle();
    },

    /** The name on the login kept on this phone, or null. */
    savedLoginName: async (): Promise<string | null> => (await repo.loadSavedLogin())?.first_name ?? null,
    rememberUser: (user: User | null) => repo.cacheUser(user),
    keepFresh: () => repo.keepFresh(),
    onExpired: (handler: () => void) => repo.onExpired(handler),
  };
}
