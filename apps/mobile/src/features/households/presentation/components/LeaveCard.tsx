import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button, Card, Text } from '@/components/ui';
import { useTheme } from '@/theme';
import type { Household } from '@/types/api';

import { useLeaveHouseholdViewModel } from '../viewmodels/useHouseholdViewModel';

export function LeaveCard({ household: h }: { household: Household }) {
  const { spacing } = useTheme();
  const { state, actions } = useLeaveHouseholdViewModel(h);
  const { owner } = state;
  return (
    <Card style={{ gap: spacing.sm }}>
      <Text variant="h2">{owner ? 'Leave or delete' : 'Leave household'}</Text>
      {state.othersRemain ? (
        <Text tone="secondary">Make someone else the owner before you leave, or delete the household for everyone.</Text>
      ) : null}
      {state.confirming ? (
        <View style={{ gap: spacing.xs }}>
          <Text>{owner ? 'Delete this household? Everyone’s own account and data stay as they are.' : 'Leave this household?'}</Text>
          <Button
            title={owner ? 'Delete household' : 'Leave'}
            variant="secondary"
            loading={state.leaving}
            onPress={actions.confirm}
          />
          <Button title="Cancel" variant="ghost" onPress={actions.cancel} />
        </View>
      ) : (
        <Button title={owner ? 'Delete household' : 'Leave household'} variant="ghost" onPress={actions.ask} />
      )}
      <FormError message={state.error} />
    </Card>
  );
}
