import { allergenLabel } from '@/features/foods/domain/usecases/portion';
import type { HouseholdFoodCheck, HouseholdMember, HouseholdRole } from '@/types/api';

import type { HouseholdRepository, InviteRole } from '../repositories/HouseholdRepository';

const INVITE_CODE_LENGTH = 10;

/** People type codes with spaces and dashes. */
export const isInviteCode = (typed: string): boolean => typed.replace(/[-\s]/g, '').length === INVITE_CODE_LENGTH;

/** The owner may invite adults. Adults may invite members. Members may invite nobody. */
export function rolesToInvite(yours: HouseholdRole): InviteRole[] {
  if (yours === 'owner') return ['member', 'adult'];
  return yours === 'adult' ? ['member'] : [];
}

/** What a member shares about food safety, or null when they share nothing. */
export function safetySummary(m: HouseholdMember): { allergies: string; diet: string | null } | null {
  const fs = m.food_safety;
  if (!fs) return null;
  let allergies = 'No known allergies';
  if (fs.allergy_status === 'unknown') allergies = 'Allergies not answered yet';
  else if (fs.allergies.length > 0) {
    allergies = `Allergies: ${fs.allergies.map((a) => `${a.custom_name ?? allergenLabel(a.allergen)}${a.severity === 'severe' ? ' (severe)' : ''}`).join(', ')}`;
  }
  return { allergies, diet: fs.dietary_restrictions.length > 0 ? `Diet: ${fs.dietary_restrictions.join(', ')}` : null };
}

/** The answer for the whole household. `gap` names the people we could not check for. */
export function checkSummary(c: HouseholdFoodCheck): { verdict: string; gap: string | null } {
  const n = c.not_shared;
  let verdict = 'Fits everyone in your household.';
  if (c.conflict) verdict = 'This food may not suit everyone. See who below.';
  else if (n > 0) verdict = 'Fits everyone who shares their needs.';
  const gap = n > 0 ? `${n} ${n === 1 ? 'person has' : 'people have'} not shared allergies or diet, so we cannot check for them. Ask before serving.` : null;
  return { verdict, gap };
}

export function createHouseholdUseCases(repo: HouseholdRepository) {
  return {
    mine: (signal?: AbortSignal) => repo.mine(signal),
    create: (name: string) => repo.create(name.trim()),
    join: (code: string) => repo.join(code),
    updateMe: (change: { display_name?: string; share_food_safety?: boolean }) => repo.updateMe(change),
    setRole: (userId: string, role: HouseholdRole) => repo.setRole(userId, role),
    removeMember: (userId: string) => repo.removeMember(userId),
    /** An owner cannot leave, so for them this deletes the household. */
    leave: (role: HouseholdRole) => (role === 'owner' ? repo.delete() : repo.leave()),
    invites: (signal?: AbortSignal) => repo.invites(signal),
    invite: (role: InviteRole) => repo.invite(role),
    revokeInvite: (id: string) => repo.revokeInvite(id),
    checkFood: (foodId: string, signal?: AbortSignal) => repo.checkFood(foodId, signal),
  };
}
