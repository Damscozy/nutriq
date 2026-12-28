import { AppState } from 'react-native';

import { api, expireSession } from '@/services/api/instance';
import { tokenManager } from '@/services/api/token-manager';

const LEAD_MS = 60_000;

/** Time until the access token should be replaced: a minute before it ends, or null when that is not known. */
export function refreshDelay(expiresAt: string | undefined, now: number): number | null {
  const at = Date.parse(expiresAt ?? '');
  return Number.isNaN(at) ? null : Math.max(0, at - now - LEAD_MS);
}

/**
 * Replaces the access token before it ends, so requests do not fail first and wait for a new one. Requests still
 * refresh by themselves after a 401 (services/api/client.ts), and both share one refresh at a time.
 */
export function startTokenRefresh(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const refresh = async () => {
    try {
      if (!(await api.refreshTokens())) expireSession();
    } catch {
      // Offline or server trouble: the next request or the next return to the app tries again.
    }
  };
  /** `least` stops a phone with a wrong clock from refreshing in a loop. */
  const schedule = (least: number) => {
    clearTimeout(timer);
    const delay = refreshDelay(tokenManager.get()?.access_expires_at, Date.now());
    if (delay !== null && AppState.currentState === 'active') timer = setTimeout(() => void refresh(), Math.max(least, delay));
  };

  schedule(0);
  const unsubscribe = tokenManager.subscribe(() => schedule(LEAD_MS));
  const sub = AppState.addEventListener('change', (s) => (s === 'active' ? schedule(0) : clearTimeout(timer)));
  return () => {
    clearTimeout(timer);
    unsubscribe();
    sub.remove();
  };
}
