import { useState } from 'react';
import { Share } from 'react-native';

import { confirm } from '@/components/ui/ConfirmSheet';
import { useAsyncAction } from '@/hooks/useAsyncAction';
import type { Household, HouseholdInvite, HouseholdMember, HouseholdRole } from '@/types/api';

import type { InviteRole } from '../../domain/repositories/HouseholdRepository';
import { isInviteCode, rolesToInvite, safetySummary } from '../../domain/usecases/households';
import {
  useCreateHousehold,
  useCreateInvite,
  useHousehold,
  useHouseholdInvites,
  useJoinHousehold,
  useLeaveHousehold,
  useRemoveMember,
  useRevokeInvite,
  useSetMemberRole,
  useUpdateMyMembership,
} from '../queries';

export function useHouseholdViewModel() {
  const q = useHousehold();
  const household = q.data ?? null;
  const me = household?.members.find((m) => m.is_you);
  return {
    state: {
      title: household?.name ?? 'Household',
      loading: q.isPending,
      error: q.isError ? q.error : null,
      /** Null until the person starts or joins one. */
      joined: household && me ? { household, me, canInvite: rolesToInvite(household.your_role).length > 0 } : null,
    },
    actions: { retry: () => void q.refetch() },
  };
}

export function useStartHouseholdViewModel() {
  const create = useCreateHousehold();
  const join = useJoinHousehold();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const { error, run } = useAsyncAction();
  return {
    state: { name, code, error, creating: create.isPending, joining: join.isPending, canCreate: name.trim().length > 0, canJoin: isInviteCode(code) },
    actions: {
      setName,
      setCode,
      create: () => void run(() => create.mutateAsync(name)),
      join: () => void run(() => join.mutateAsync(code)),
    },
  };
}

export function useMemberViewModel(m: HouseholdMember, yourRole: HouseholdRole) {
  const setRole = useSetMemberRole();
  const remove = useRemoveMember();
  const { error, run } = useAsyncAction();
  return {
    state: { error, canManage: yourRole === 'owner' && !m.is_you, safety: safetySummary(m) },
    actions: {
      setRole: (role: InviteRole) => void run(() => setRole.mutateAsync({ userId: m.user_id, role })),
      makeOwner: () =>
        confirm({
          title: `Make ${m.display_name} the owner?`,
          message: `${m.display_name} will manage the household and you will become an adult.`,
          action: 'Hand over',
          onConfirm: () => setRole.mutateAsync({ userId: m.user_id, role: 'owner' }),
        }),
      remove: () =>
        confirm({
          title: `Remove ${m.display_name}?`,
          message: `${m.display_name} will leave the household. Their own account is not affected.`,
          action: 'Remove from household',
          danger: true,
          onConfirm: () => remove.mutateAsync(m.user_id),
        }),
    },
  };
}

export function useMySharingViewModel(me: HouseholdMember) {
  const update = useUpdateMyMembership();
  const { error, run } = useAsyncAction();
  const [name, setName] = useState(me.display_name);
  const newName = name.trim();
  return {
    state: {
      name,
      error,
      saving: update.isPending,
      // Shows the choice at once, while it is being saved.
      sharing: (update.isPending ? update.variables.share_food_safety : undefined) ?? me.share_food_safety,
      nameChanged: newName !== me.display_name && newName.length > 0,
    },
    actions: {
      setName,
      setSharing: (v: boolean) => void run(() => update.mutateAsync({ share_food_safety: v })),
      saveName: () => void run(() => update.mutateAsync({ display_name: newName })),
    },
  };
}

export function useInvitesViewModel(yourRole: HouseholdRole) {
  const invites = useHouseholdInvites();
  const create = useCreateInvite();
  const revoke = useRevokeInvite();
  const { error, run } = useAsyncAction();
  const [fresh, setFresh] = useState<HouseholdInvite | null>(null);
  return {
    state: {
      roles: rolesToInvite(yourRole),
      inviting: create.isPending ? create.variables : null,
      /** Shown once: the server does not keep it. */
      newCode: fresh?.code ?? null,
      invites: (invites.data ?? []).map((i) => ({ id: i.id, role: i.role, expires: new Date(i.expires_at).toLocaleDateString() })),
      error,
    },
    actions: {
      invite: (role: InviteRole) => void run(async () => setFresh(await create.mutateAsync(role))),
      share: () => {
        if (fresh?.code) void Share.share({ message: `Join my household on NutriQ with this code: ${fresh.code}` });
      },
      revoke: (id: string) => void run(() => revoke.mutateAsync(id)),
    },
  };
}

export function useLeaveHouseholdViewModel(h: Household) {
  const leave = useLeaveHousehold();
  const owner = h.your_role === 'owner';
  return {
    state: { owner, othersRemain: owner && h.members.length > 1 },
    actions: {
      leave: () =>
        confirm({
          title: owner ? 'Delete this household?' : 'Leave this household?',
          message: owner ? 'Everyone’s own account and data stay as they are.' : 'Your own account and data stay as they are.',
          action: owner ? 'Delete' : 'Leave',
          danger: true,
          onConfirm: () => leave.mutateAsync(h.your_role),
        }),
    },
  };
}
