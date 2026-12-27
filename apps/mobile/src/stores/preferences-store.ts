import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { StorageKeys, zustandStorage } from '@/services/storage/async';
import type { ThemePreference } from '@/types/api';

/** Non-sensitive device preferences (AsyncStorage). Server-owned profile data lives in TanStack Query. */
interface PreferencesState {
  theme: ThemePreference;
  setTheme: (t: ThemePreference) => void;
  /** The season whose festive icon was turned down on Home. */
  seasonDismissed: string | null;
  dismissSeason: (id: string) => void;
  /** The user who turned on biometric sign-in here. Per user, so nobody else's account opens with this phone's face. */
  biometricUserId: string | null;
  /** The user who was last offered biometric sign-in, to ask only once. */
  biometricOfferedTo: string | null;
  appLock: boolean;
  /** How long the app can be in the background before it locks. */
  lockAfterSeconds: number;
  setSecurity: (s: Partial<Pick<PreferencesState, 'biometricUserId' | 'biometricOfferedTo' | 'appLock' | 'lockAfterSeconds'>>) => void;
}

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      theme: 'light',
      setTheme: (theme) => set({ theme }),
      seasonDismissed: null,
      dismissSeason: (seasonDismissed) => set({ seasonDismissed }),
      biometricUserId: null,
      biometricOfferedTo: null,
      appLock: false,
      lockAfterSeconds: 60,
      setSecurity: (s) => set(s),
    }),
    {
      name: StorageKeys.preferences,
      storage: zustandStorage,
      version: 1,
      // Version 0 saved 'system' for everyone who never chose, before light became the default.
      migrate: (saved) => {
        const s = saved as PreferencesState;
        return s.theme === 'system' ? { ...s, theme: 'light' } : s;
      },
    },
  ),
);
