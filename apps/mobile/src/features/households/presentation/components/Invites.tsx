import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button, ButtonRow, Chip, SectionCard, Text } from '@/components/ui';
import { useTheme } from '@/theme';
import type { HouseholdRole } from '@/types/api';

import { ROLE_LABEL } from '../labels';
import { useInvitesViewModel } from '../viewmodels/useHouseholdViewModel';

/** Create, share and cancel invite codes. */
export function Invites({ yourRole }: { yourRole: HouseholdRole }) {
  const { spacing } = useTheme();
  const { state, actions } = useInvitesViewModel(yourRole);
  return (
    <SectionCard title="Invite someone">
      <Text tone="secondary">They need their own NutriQ account. Codes work once and expire after 7 days.</Text>
      <ButtonRow>
        {state.roles.map((r) => (
          <Button
            key={r}
            title={r === 'adult' ? 'Invite an adult' : 'Invite a member'}
            variant="secondary"
            loading={state.inviting === r}
            onPress={() => actions.invite(r)}
          />
        ))}
      </ButtonRow>
      {state.newCode ? (
        <View style={{ gap: spacing.xs }} accessibilityLabel="New invite code">
          <Text variant="h2" selectable>
            {state.newCode}
          </Text>
          <Text variant="caption" tone="secondary">
            Copy it now: we only show it once.
          </Text>
          <Button
            title="Share code"
            variant="ghost"
            onPress={actions.share}
          />
        </View>
      ) : null}
      {state.invites.map((i) => (
        <View key={i.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text variant="caption" style={{ flex: 1 }}>
            {`${ROLE_LABEL[i.role]} invite, expires ${i.expires}`}
          </Text>
          <Chip label="Cancel" onPress={() => actions.revoke(i.id)} />
        </View>
      ))}
      <FormError message={state.error} />
    </SectionCard>
  );
}
