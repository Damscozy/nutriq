import { FormError } from '@/components/forms/FormError';
import { Button, SectionCard, Text, TextField } from '@/components/ui';

import { useStartHouseholdViewModel } from '../viewmodels/useHouseholdViewModel';

/** For someone who is not in a household: start one, or join with a code. */
export function StartHousehold() {
  const { state, actions } = useStartHouseholdViewModel();
  return (
    <>
      <SectionCard title="Start a household">
        <Text tone="secondary">
          Link accounts with the people you cook for. Everyone keeps their own profile, plan and targets.
        </Text>
        <TextField label="Household name" icon="house" autoCapitalize="words" value={state.name} onChangeText={actions.setName} maxLength={60} />
        <Button
          title="Create household"
          loading={state.creating}
          disabled={!state.canCreate}
          onPress={actions.create}
        />
      </SectionCard>
      <SectionCard title="Join with a code">
        <TextField label="Invite code" icon="ticket" value={state.code} onChangeText={actions.setCode} autoCapitalize="characters" autoComplete="off" autoCorrect={false} maxLength={12} />
        <Button
          title="Join household"
          variant="secondary"
          loading={state.joining}
          disabled={!state.canJoin}
          onPress={actions.join}
        />
      </SectionCard>
      <FormError message={state.error} />
    </>
  );
}
