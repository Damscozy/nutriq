import { expect, it } from 'vitest';

import { outcome, why } from './pages/Messages';

it('sums up what happened to a message', () => {
  expect(outcome({ channel: 'push', counts: { sent: 1200, accepted: 34, failed: 2 } })).toBe('1,234 sent · 2 failed');
  expect(outcome({ channel: 'email', counts: { queued: 3, sending: 1 } })).toBe('4 waiting');
});

it('says in words why a message did not arrive', () => {
  expect(why('InvalidCredentials')).toContain('Firebase');
  expect(why('status_422')).toBe('the email service refused it (422)');
  expect(why('SomethingNew')).toBe('somethingnew');
});
