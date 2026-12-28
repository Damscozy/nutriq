import { create } from 'zustand';

import { usePreferencesStore } from '@/stores/preferences-store';
import type { AuthResponse, User } from '@/types/api';

import { sessionUseCases } from '../../di';
import type { SessionStatus } from '../../domain/models/session';
import type { SignOutOptions } from '../../domain/usecases/session';

export { routeFor, type SessionRoute, type SessionStatus } from '../../domain/models/session';

interface SessionState {
  status: SessionStatus;
  user: User | null;
  /** True when we restored a session while offline and could not confirm it with the server. */
  unconfirmed: boolean;
  restore: () => Promise<void>;
  signIn: (res: AuthResponse) => Promise<void>;
  /** Call it only after a biometric check. */
  signInWithSavedLogin: () => Promise<void>;
  setUser: (user: User) => void;
  signOut: (opts?: SignOutOptions) => Promise<void>;
}

/** Listeners (e.g. the query client) clear user-scoped caches on sign-out. */
const signOutListeners = new Set<() => void>();
export function onSignOut(l: () => void): () => void {
  signOutListeners.add(l);
  return () => signOutListeners.delete(l);
}

export const useSessionStore = create<SessionState>((set, get) => ({
  status: 'restoring',
  user: null,
  unconfirmed: false,

  async restore() {
    const session = await sessionUseCases.restore();
    set(session ? { status: 'signedIn', ...session } : { status: 'signedOut', user: null });
  },

  async signIn(res) {
    set({ status: 'signedIn', user: await sessionUseCases.signIn(res), unconfirmed: false });
  },

  async signInWithSavedLogin() {
    set({ status: 'signedIn', user: await sessionUseCases.signInWithSavedLogin(), unconfirmed: false });
  },

  setUser(user) {
    set({ user });
  },

  async signOut(opts) {
    const user = get().user;
    const keep = !opts && !!user && usePreferencesStore.getState().biometricUserId === user.id;
    await sessionUseCases.signOut(opts ?? {}, keep ? user : null);
    signOutListeners.forEach((l) => l());
    if (get().status !== 'signedOut') set({ status: 'signedOut', user: null, unconfirmed: false });
  },
}));

// Keep the last known user (a non-sensitive profile summary) for offline launches.
useSessionStore.subscribe((s, prev) => {
  if (s.user !== prev.user) void sessionUseCases.rememberUser(s.user);
});

sessionUseCases.onExpired(() => {
  void useSessionStore.getState().signOut({ remote: false });
});
