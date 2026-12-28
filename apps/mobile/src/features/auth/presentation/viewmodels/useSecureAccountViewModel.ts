import { useSessionStore } from '../state/session-store';

/** Which page can help depends on whether this phone is signed in. */
export function useSecureAccountViewModel() {
  const signedIn = useSessionStore((s) => s.status === 'signedIn');
  return { state: { destination: signedIn ? ('/settings/change-password' as const) : ('/forgot-password' as const) } };
}
