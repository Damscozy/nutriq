import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { StorageKeys, zustandStorage } from '@/services/storage/async';
import type { ThemePreference } from '@/types/api';

/** Non-sensitive device preferences (AsyncStorage). Server-owned profile data lives in TanStack Query. */
interface PreferencesState {
  theme: ThemePreference;
  setTheme: (t: ThemePreference) => void;
}

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      theme: 'system',
      setTheme: (theme) => set({ theme }),
    }),
    { name: StorageKeys.preferences, storage: zustandStorage },
  ),
);
