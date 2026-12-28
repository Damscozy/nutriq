import type { HouseholdFoodCheck, HouseholdMember } from '@/types/api';

import type { HouseholdRepository } from '../domain/repositories/HouseholdRepository';
import { checkSummary, createHouseholdUseCases, isInviteCode, rolesToInvite, safetySummary } from '../domain/usecases/households';

it('reads codes however they are typed', () => {
  expect(isInviteCode('ABCDE-12345')).toBe(true);
  expect(isInviteCode('ABCDE 1234')).toBe(false);
});

it('deletes the household for its owner, and only leaves it for everyone else', async () => {
  const repo = { delete: jest.fn(async () => undefined), leave: jest.fn(async () => undefined) };
  const useCases = createHouseholdUseCases(repo as unknown as HouseholdRepository);
  await useCases.leave('adult');
  expect(repo.delete).not.toHaveBeenCalled();
  await useCases.leave('owner');
  expect(repo.delete).toHaveBeenCalledTimes(1);
  expect(rolesToInvite('member')).toEqual([]);
});

it('never says a food fits everyone when someone has not shared their needs', () => {
  const check = (conflict: boolean, not_shared: number) => checkSummary({ conflict, not_shared } as HouseholdFoodCheck);
  expect(check(false, 0)).toEqual({ verdict: 'Fits everyone in your household.', gap: null });
  expect(check(false, 1).verdict).toBe('Fits everyone who shares their needs.');
  expect(check(false, 1).gap).toContain('1 person has not shared');
  expect(safetySummary({ food_safety: null } as unknown as HouseholdMember)).toBeNull();
});
