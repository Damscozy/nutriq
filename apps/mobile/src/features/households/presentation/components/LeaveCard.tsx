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
      <Button title={owner ? 'Delete household' : 'Leave household'} variant="ghost" onPress={actions.leave} />
    </Card>
  );
}
