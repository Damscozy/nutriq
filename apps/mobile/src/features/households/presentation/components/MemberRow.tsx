import { FormError } from '@/components/forms/FormError';
import { Card, Chip, Text, Wrap } from '@/components/ui';
import { useTheme } from '@/theme';
import type { HouseholdMember, HouseholdRole } from '@/types/api';

import { ROLE_LABEL } from '../labels';
import { useMemberViewModel } from '../viewmodels/useHouseholdViewModel';

/** One person, what they share, and what the owner can change about them. */
export function MemberRow({ m, yourRole }: { m: HouseholdMember; yourRole: HouseholdRole }) {
  const { spacing } = useTheme();
  const { state, actions } = useMemberViewModel(m, yourRole);
  const { canManage, safety } = state;
  return (
    <Card style={{ gap: spacing.xs }}>
      <Text variant="bodyStrong">{`${m.display_name}${m.is_you ? ' (you)' : ''} · ${ROLE_LABEL[m.role]}`}</Text>
      {safety ? (
        <Text variant="caption">{safety.allergies}</Text>
      ) : (
        <Text variant="caption" tone="secondary">
          Has not shared allergies or diet
        </Text>
      )}
      {safety?.diet ? <Text variant="caption">{safety.diet}</Text> : null}
      {canManage ? (
        <Wrap>
          {m.role !== 'adult' ? <Chip label="Make adult" onPress={() => actions.setRole('adult')} /> : null}
          {m.role !== 'member' ? <Chip label="Make member" onPress={() => actions.setRole('member')} /> : null}
          <Chip label="Make owner" onPress={() => actions.makeOwner()} />
          <Chip label="Remove" onPress={() => actions.remove()} />
        </Wrap>
      ) : null}
      <FormError message={state.error} />
    </Card>
  );
}
