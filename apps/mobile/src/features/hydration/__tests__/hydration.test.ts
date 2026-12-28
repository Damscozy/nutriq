import { goalShare } from '../domain/usecases/hydration';

it('never fills past the goal, or divides by a missing one', () => {
  expect(goalShare(3000, 2000)).toBe(1);
  expect(goalShare(500, 0)).toBe(0);
});
