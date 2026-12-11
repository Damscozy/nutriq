import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { householdApi } from '@/services/api/endpoints';
import { ApiError } from '@/services/api/errors';
import { queryKeys } from '@/services/query/client';
import type { Household, HouseholdRole } from '@/types/api';

/** The caller's household, or null when they are not in one (404 is an expected state). */
export function useHousehold() {
  return useQuery({
    queryKey: queryKeys.household,
    queryFn: async ({ signal }) => {
      try {
        return await householdApi.get({ signal });
      } catch (e) {
        if (e instanceof ApiError && e.code === 'NOT_FOUND') return null;
        throw e;
      }
    },
  });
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

export const useCreateHousehold = () => useHouseholdMutation((name: string) => householdApi.create(name));
export const useJoinHousehold = () => useHouseholdMutation((code: string) => householdApi.join(code));
export const useUpdateMyMembership = () =>
  useHouseholdMutation((body: { display_name?: string; share_food_safety?: boolean }) => householdApi.updateMe(body));
export const useSetMemberRole = () =>
  useHouseholdMutation(({ userId, role }: { userId: string; role: HouseholdRole }) => householdApi.setRole(userId, role));
export const useRemoveMember = () => useHouseholdMutation((userId: string) => householdApi.removeMember(userId));

/** Leaving (or deleting) clears the household from the cache: the screen falls back to create/join. */
export function useLeaveHousehold() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (deleteAll: boolean) => (deleteAll ? householdApi.remove() : householdApi.leave()),
    onSuccess: () => {
      qc.setQueryData(queryKeys.household, null);
      void qc.invalidateQueries({ queryKey: ['household'] });
    },
  });
}

export function useHouseholdInvites(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.householdInvites,
    queryFn: ({ signal }) => householdApi.invites({ signal }),
    enabled,
  });
}

export function useCreateInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (role: 'adult' | 'member') => householdApi.invite(role),
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.householdInvites }),
  });
}

export function useRevokeInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => householdApi.revokeInvite(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.householdInvites }),
  });
}

export function useHouseholdFoodCheck(foodId: string) {
  return useQuery({
    queryKey: queryKeys.householdFoodCheck(foodId),
    queryFn: ({ signal }) => householdApi.checkFood(foodId, { signal }),
    enabled: !!foodId,
  });
}
