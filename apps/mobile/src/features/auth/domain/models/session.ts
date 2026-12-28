import type { User } from '@/types/api';

export type SessionStatus = 'restoring' | 'signedOut' | 'signedIn';

/** Where the user belongs right now. */
export type SessionRoute = 'restoring' | 'auth' | 'verify-email' | 'onboarding' | 'app';

export function routeFor(status: SessionStatus, user: User | null): SessionRoute {
  if (status === 'restoring') return 'restoring';
  if (status === 'signedOut' || !user) return 'auth';
  if (!user.email_verified) return 'verify-email';
  if (!user.onboarding_completed) return 'onboarding';
  return 'app';
}
