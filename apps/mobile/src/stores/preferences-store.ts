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
}

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      theme: 'system',
      setTheme: (theme) => set({ theme }),
      seasonDismissed: null,
      dismissSeason: (seasonDismissed) => set({ seasonDismissed }),
    }),
    { name: StorageKeys.preferences, storage: zustandStorage },
  ),
);
