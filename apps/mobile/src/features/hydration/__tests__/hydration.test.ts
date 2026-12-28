import { DRINK_LIMITS, goalShare, parseMl } from '../domain/usecases/hydration';

it('accepts only whole amounts within the limits', () => {
  expect(parseMl('250', DRINK_LIMITS)).toBe(250);
  for (const bad of ['', '9', '3001', '250.5', 'abc']) expect(parseMl(bad, DRINK_LIMITS)).toBeNull();
});

it('never fills past the goal, or divides by a missing one', () => {
  expect(goalShare(3000, 2000)).toBe(1);
  expect(goalShare(500, 0)).toBe(0);
});
