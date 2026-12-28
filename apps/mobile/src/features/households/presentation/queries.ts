import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/services/query/client';
import type { Household, HouseholdRole } from '@/types/api';

import { householdUseCases } from '../di';
import type { InviteRole } from '../domain/repositories/HouseholdRepository';

/** The caller's household, or null when they are not in one. */
export function useHousehold(enabled = true) {
  return useQuery({ enabled, queryKey: queryKeys.household, queryFn: ({ signal }) => householdUseCases.mine(signal) });
}

function useHouseholdMutation<V>(fn: (v: V) => Promise<Household | void>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (data) => {
      if (data) qc.setQueryData(queryKeys.household, data);
      void qc.invalidateQueries({ queryKey: ['household'] });
    },
  });
}

export const useCreateHousehold = () => useHouseholdMutation((name: string) => householdUseCases.create(name));
export const useJoinHousehold = () => useHouseholdMutation((code: string) => householdUseCases.join(code));
export const useUpdateMyMembership = () =>
  useHouseholdMutation((change: { display_name?: string; share_food_safety?: boolean }) => householdUseCases.updateMe(change));
export const useSetMemberRole = () =>
  useHouseholdMutation(({ userId, role }: { userId: string; role: HouseholdRole }) => householdUseCases.setRole(userId, role));
export const useRemoveMember = () => useHouseholdMutation((userId: string) => householdUseCases.removeMember(userId));

/** Leaving (or deleting) clears the household from the cache: the screen falls back to create/join. */
export function useLeaveHousehold() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (role: HouseholdRole) => householdUseCases.leave(role),
    onSuccess: () => {
      qc.setQueryData(queryKeys.household, null);
      void qc.invalidateQueries({ queryKey: ['household'] });
    },
  });
}

export function useHouseholdInvites() {
  return useQuery({ queryKey: queryKeys.householdInvites, queryFn: ({ signal }) => householdUseCases.invites(signal) });
}

function useInviteMutation<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.householdInvites }) });
}

export const useCreateInvite = () => useInviteMutation((role: InviteRole) => householdUseCases.invite(role));
export const useRevokeInvite = () => useInviteMutation((id: string) => householdUseCases.revokeInvite(id));

export function useHouseholdFoodCheck(foodId: string) {
  return useQuery({ queryKey: queryKeys.householdFoodCheck(foodId), queryFn: ({ signal }) => householdUseCases.checkFood(foodId, signal), enabled: !!foodId });
}
