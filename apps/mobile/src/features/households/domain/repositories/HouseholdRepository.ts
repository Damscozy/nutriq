import type { Household, HouseholdFoodCheck, HouseholdInvite, HouseholdRole } from '@/types/api';

export type InviteRole = 'adult' | 'member';

export interface HouseholdRepository {
  /** Null when the person is not in a household. */
  mine(signal?: AbortSignal): Promise<Household | null>;
  create(name: string): Promise<Household>;
  join(code: string): Promise<Household>;
  updateMe(change: { display_name?: string; share_food_safety?: boolean }): Promise<Household>;
  setRole(userId: string, role: HouseholdRole): Promise<Household>;
  removeMember(userId: string): Promise<void>;
  leave(): Promise<void>;
  /** For everyone in it. */
  delete(): Promise<void>;
  invites(signal?: AbortSignal): Promise<HouseholdInvite[]>;
  invite(role: InviteRole): Promise<HouseholdInvite>;
  revokeInvite(id: string): Promise<void>;
  checkFood(foodId: string, signal?: AbortSignal): Promise<HouseholdFoodCheck>;
}
