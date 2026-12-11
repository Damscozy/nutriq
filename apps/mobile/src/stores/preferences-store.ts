import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { StorageKeys, zustandStorage } from '@/services/storage/async';
import type { ThemePreference, UnitSystem } from '@/types/api';

/** Non-sensitive device preferences (AsyncStorage). Server-owned profile data lives in TanStack Query. */
interface PreferencesState {
  theme: ThemePreference;
  unitSystem: UnitSystem;
  setTheme: (t: ThemePreference) => void;
  setUnitSystem: (u: UnitSystem) => void;
}

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      theme: 'system',
      unitSystem: 'metric',
      setTheme: (theme) => set({ theme }),
      setUnitSystem: (unitSystem) => set({ unitSystem }),
    }),
    { name: StorageKeys.preferences, storage: zustandStorage },
  ),
);
