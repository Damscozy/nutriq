import type { AuthTokens, User } from '@/types/api';

/** The login kept on this phone after signing out, for coming back with a face or fingerprint. */
export interface SavedLogin {
  refresh_token: string;
  first_name: string;
}

export interface SessionRepository {
  /** Reads the stored tokens. False when nobody is signed in. */
  restoreTokens(): Promise<boolean>;
  tokens(): AuthTokens | null;
  setTokens(tokens: AuthTokens): Promise<void>;
  clearTokens(): Promise<void>;
  me(): Promise<User>;
  refresh(refreshToken: string): Promise<AuthTokens>;
  revoke(refreshToken: string): Promise<void>;
  revokeAll(): Promise<void>;
  signOutOfGoogle(): Promise<void>;
  loadSavedLogin(): Promise<SavedLogin | null>;
  saveLogin(login: SavedLogin): Promise<void>;
  clearSavedLogin(): Promise<void>;
  /** The last known profile summary, for opening the app offline. */
  cachedUser(): Promise<User | null>;
  cacheUser(user: User | null): Promise<void>;
  /** Replaces the access token before it ends. Returns a stop function. */
  keepFresh(): () => void;
  onExpired(handler: () => void): void;
}
