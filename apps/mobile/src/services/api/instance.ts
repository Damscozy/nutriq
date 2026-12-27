import { env, API_TIMEOUT_MS } from '@/config/env';
import { isOnlineNow } from '@/stores/network-store';
import { createApiClient } from './client';
import { tokenManager } from './token-manager';

type Handler = () => void;
let sessionExpiredHandler: Handler | null = null;

/** The session store registers itself here to sign the user out when refresh fails. */
export function setSessionExpiredHandler(h: Handler | null) {
  sessionExpiredHandler = h;
}

export const expireSession = () => sessionExpiredHandler?.();

export const api = createApiClient({
  getBaseUrl: () => env.apiUrl,
  tokens: tokenManager,
  onSessionExpired: expireSession,
  isOnline: isOnlineNow,
  defaultTimeoutMs: API_TIMEOUT_MS,
  logger: env.isDev && process.env.NODE_ENV !== 'test' ? (line) => console.log(line) : undefined,
});
