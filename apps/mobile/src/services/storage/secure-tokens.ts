import * as SecureStore from 'expo-secure-store';

import type { AuthTokens } from '@/types/api';

const KEY = 'nutriq.auth.tokens';

/** Tokens live ONLY in SecureStore (Keychain / Keystore) — ADR-002. */
export const tokenStorage = {
  async load(): Promise<AuthTokens | null> {
    try {
      const raw = await SecureStore.getItemAsync(KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<AuthTokens>;
      if (typeof parsed.access_token !== 'string' || typeof parsed.refresh_token !== 'string') return null;
      return parsed as AuthTokens;
    } catch {
      return null;
    }
  },
  async save(tokens: AuthTokens): Promise<void> {
    await SecureStore.setItemAsync(KEY, JSON.stringify(tokens));
  },
  async clear(): Promise<void> {
    await SecureStore.deleteItemAsync(KEY);
  },
};
