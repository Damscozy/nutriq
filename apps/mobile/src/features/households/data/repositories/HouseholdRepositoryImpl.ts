import { ApiError } from '@/core/domain/errors';
import { householdApi } from '@/services/api/endpoints';

import type { HouseholdRepository } from '../../domain/repositories/HouseholdRepository';

export const householdRepository: HouseholdRepository = {
  async mine(signal) {
    try {
      return await householdApi.get({ signal });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'NOT_FOUND') return null;
      throw e;
    }
  },
  create: (name) => householdApi.create(name),
  join: (code) => householdApi.join(code),
  updateMe: (change) => householdApi.updateMe(change),
  setRole: (userId, role) => householdApi.setRole(userId, role),
  removeMember: (userId) => householdApi.removeMember(userId),
  leave: () => householdApi.leave(),
  delete: () => householdApi.remove(),
  invites: async (signal) => (await householdApi.invites({ signal })).items,
  invite: (role) => householdApi.invite(role),
  revokeInvite: (id) => householdApi.revokeInvite(id),
  checkFood: (foodId, signal) => householdApi.checkFood(foodId, { signal }),
};
