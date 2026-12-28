import { Stack, useLocalSearchParams } from 'expo-router';

import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';

import { useHouseholdFoodCheck } from '../queries';
import { CHECK_LABEL } from '../labels';

/** Runs the normal allergy and diet checks for everyone in the household who shares them. */
export function HouseholdFoodCheckScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { spacing } = useTheme();
  const q = useHouseholdFoodCheck(id ?? '');
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Household check' }} />
      {q.isPending ? (
        <CardSkeleton />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <>
          <Text variant="h2">{q.data.food_name}</Text>
          <Card>
            <Text tone={q.data.conflict ? 'warning' : 'default'}>
              {q.data.conflict
                ? 'This food may not suit everyone. See who below.'
                : q.data.not_shared > 0
                  ? 'Fits everyone who shares their needs.'
                  : 'Fits everyone in your household.'}
            </Text>
            {q.data.not_shared > 0 ? (
              <Text variant="caption" tone="secondary">
                {`${q.data.not_shared} ${q.data.not_shared === 1 ? 'person has' : 'people have'} not shared allergies or diet, so we cannot check for them. Ask before serving.`}
              </Text>
            ) : null}
          </Card>
          {q.data.members.map((m) => (
            <Card key={m.user_id} style={{ gap: spacing.xs }}>
              <Text variant="bodyStrong">{`${m.display_name}${m.is_you ? ' (you)' : ''}`}</Text>
              <Text tone={m.status === 'eligible' ? 'primary' : m.status === 'not_shared' ? 'secondary' : 'warning'}>
                {CHECK_LABEL[m.status]}
              </Text>
              {m.reasons
                .filter((r) => r.effect !== 'info')
                .map((r) => (
                  <Text key={`${r.code}-${r.message}`} variant="caption">
                    {`• ${r.message}`}
                  </Text>
                ))}
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
