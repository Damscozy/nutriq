import { Stack } from 'expo-router';

import { CardSkeleton, ErrorState, Screen, Text } from '@/components/ui';

import { Invites } from '../components/Invites';
import { LeaveCard } from '../components/LeaveCard';
import { MemberRow } from '../components/MemberRow';
import { MySharing } from '../components/MySharing';
import { StartHousehold } from '../components/StartHousehold';
import { useHouseholdViewModel } from '../viewmodels/useHouseholdViewModel';

export function HouseholdScreen() {
  const { state, actions } = useHouseholdViewModel();
  const { joined } = state;
  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: state.title }} />
      {state.loading ? (
        <CardSkeleton />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={actions.retry} />
      ) : !joined ? (
        <StartHousehold />
      ) : (
        <>
          <MySharing me={joined.me} />
          <Text variant="h2">{`Members (${joined.household.members.length})`}</Text>
          {joined.household.members.map((m) => (
            <MemberRow key={m.user_id} m={m} yourRole={joined.household.your_role} />
          ))}
          {joined.canInvite ? <Invites yourRole={joined.household.your_role} /> : null}
          <LeaveCard household={joined.household} />
        </>
      )}
    </Screen>
  );
}
