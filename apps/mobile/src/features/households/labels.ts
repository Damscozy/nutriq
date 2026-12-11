import type { HouseholdMemberCheck, HouseholdRole } from '@/types/api';

export const ROLE_LABEL: Record<HouseholdRole, string> = { owner: 'Owner', adult: 'Adult', member: 'Member' };

export const CHECK_LABEL: Record<HouseholdMemberCheck['status'], string> = {
  eligible: 'Fits their needs',
  excluded: 'Not suitable',
  requires_review: 'Check first',
  insufficient_data: 'Not enough information',
  not_shared: 'Has not shared allergies or diet',
};
