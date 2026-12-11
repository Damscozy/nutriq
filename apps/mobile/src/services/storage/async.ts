import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage } from 'zustand/middleware';

/** AsyncStorage keys (non-secret data only: prefs, onboarding draft, query cache, outbox). */
export const StorageKeys = {
  preferences: 'nutriq.prefs.v1',
  onboardingDraft: 'nutriq.onboarding.draft.v1',
  queryCache: 'nutriq.query-cache.v1',
  outbox: 'nutriq.outbox.v1',
  lastTimezone: 'nutriq.last-timezone.v1',
  notificationState: 'nutriq.notifications.v1',
  recentlyViewedFoods: 'nutriq.foods.recently-viewed.v1',
} as const;

export const zustandStorage = createJSONStorage(() => AsyncStorage);

export async function readJSON<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function writeJSON(key: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

export async function removeKey(key: string): Promise<void> {
  await AsyncStorage.removeItem(key);
}

export { AsyncStorage };
