import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import type { AuthTokens } from '@/types/api';

const KEY = 'nutriq.auth.tokens';

/**
 * Tokens live ONLY in SecureStore (Keychain / Keystore) — ADR-002. The web build (used for previews) has no secure
 * storage, so there tokens are kept in memory only and a page reload signs the user out. They are never written to
 * localStorage or AsyncStorage.
 */
let memory: string | null = null;
const store =
  Platform.OS === 'web'
    ? {
        getItemAsync: async (_k: string) => memory,
        setItemAsync: async (_k: string, v: string) => void (memory = v),
        deleteItemAsync: async (_k: string) => void (memory = null),
      }
    : SecureStore;

export const tokenStorage = {
  async load(): Promise<AuthTokens | null> {
    try {
      const raw = await store.getItemAsync(KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<AuthTokens>;
      if (typeof parsed.access_token !== 'string' || typeof parsed.refresh_token !== 'string') return null;
      return parsed as AuthTokens;
    } catch {
      return null;
    }
  },
  async save(tokens: AuthTokens): Promise<void> {
    await store.setItemAsync(KEY, JSON.stringify(tokens));
  },
  async clear(): Promise<void> {
    await store.deleteItemAsync(KEY);
  },
};

const SAVED_LOGIN_KEY = 'nutriq.auth.saved-login';

/**
 * The session kept after signing out, for people who sign in with biometrics. It holds no password, stops working
 * after 30 days or "Sign out of all devices", and is only used after a biometric check.
 */
export interface SavedLogin {
  refresh_token: string;
  first_name: string;
}

export const savedLoginStorage = {
  async load(): Promise<SavedLogin | null> {
    try {
      const raw = await store.getItemAsync(SAVED_LOGIN_KEY);
      return raw ? (JSON.parse(raw) as SavedLogin) : null;
    } catch {
      return null;
    }
  },
  save: (login: SavedLogin) => store.setItemAsync(SAVED_LOGIN_KEY, JSON.stringify(login)),
  clear: () => store.deleteItemAsync(SAVED_LOGIN_KEY),
};
