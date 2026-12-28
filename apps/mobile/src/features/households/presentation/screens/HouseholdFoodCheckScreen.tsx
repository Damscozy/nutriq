import { Card } from '@/components/ui/Card';
import { PageHead } from '@/components/ui/PageHead';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';

import { CHECK_LABEL } from '../labels';
import { useHouseholdFoodCheckViewModel } from '../viewmodels/useHouseholdFoodCheckViewModel';

/** Runs the normal allergy and diet checks for everyone in the household who shares them. */
export function HouseholdFoodCheckScreen() {
  const { spacing } = useTheme();
  const { state, actions } = useHouseholdFoodCheckViewModel();
  const { check } = state;
  return (
    <Screen>
      {state.loading ? (
        <CardSkeleton />
      ) : !check ? (
        <ErrorState error={state.error} onRetry={actions.retry} />
      ) : (
        <>
          <PageHead title={check.food_name} note={check.verdict} field={check.conflict ? 'yolk' : 'leaf'} sticker={check.conflict ? 'alert' : 'house'}>
            {check.gap ? <Text variant="caption">{check.gap}</Text> : null}
          </PageHead>
          {check.members.map((m) => (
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
