import type { AuthTokens } from '@/types/api';
import { tokenStorage } from '@/services/storage/secure-tokens';

type Listener = (tokens: AuthTokens | null) => void;

/**
 * In-memory holder for the current tokens, persisted to SecureStore on change.
 * Kept separate from the session store to avoid circular imports with the API client.
 */
let current: AuthTokens | null = null;
const listeners = new Set<Listener>();

export const tokenManager = {
  get(): AuthTokens | null {
    return current;
  },
  getAccessToken(): string | null {
    return current?.access_token ?? null;
  },
  getRefreshToken(): string | null {
    return current?.refresh_token ?? null;
  },
  async setTokens(tokens: AuthTokens): Promise<void> {
    current = tokens;
    await tokenStorage.save(tokens);
    listeners.forEach((l) => l(tokens));
  },
  /** Loads persisted tokens into memory (session restore). */
  async restore(): Promise<AuthTokens | null> {
    current = await tokenStorage.load();
    return current;
  },
  async clear(): Promise<void> {
    current = null;
    await tokenStorage.clear();
    listeners.forEach((l) => l(null));
  },
  subscribe(l: Listener): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};
