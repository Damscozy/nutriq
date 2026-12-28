import { routeFor } from '../presentation/state/session-store';
import type { User } from '@/types/api';

const user = (over: Partial<User> = {}): User => ({
  id: 'u',
  email: 'a@b.co',
  email_verified: true,
  email_verified_at: null,
  full_name: 'A B',
  first_name: 'A',
  status: 'active',
  has_password: true,
  onboarding_completed: true,
  created_at: '',
  ...over,
});

describe('navigation guard', () => {
  it('routes by session state and never shows the dashboard before onboarding', () => {
    expect(routeFor('restoring', null)).toBe('restoring');
    expect(routeFor('signedOut', null)).toBe('auth');
    expect(routeFor('signedIn', user({ email_verified: false, onboarding_completed: false }))).toBe('verify-email');
    expect(routeFor('signedIn', user({ onboarding_completed: false }))).toBe('onboarding');
    expect(routeFor('signedIn', user())).toBe('app');
  });
});
