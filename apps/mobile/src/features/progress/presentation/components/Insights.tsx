import { FormError } from '@/components/forms/FormError';
import { Button, SectionCard, Text } from '@/components/ui';
import { UpgradePrompt } from '@/features/subscriptions/presentation/components/UpgradePrompt';

import type { Period } from '../../domain/repositories/ProgressRepository';
import { useInsightsViewModel } from '../viewmodels/useInsightsViewModel';

/** A short AI reading of the period, or why it is not available. */
export function Insights({ period }: { period: Period }) {
  const { state, actions } = useInsightsViewModel(period);
  const { access, insights } = state;
  if (access === 'off') {
    return (
      <SectionCard title="AI insights">
        <Text tone="secondary">AI insights are not available on this server yet. Your numbers above are still calculated from your logs.</Text>
      </SectionCard>
    );
  }
  if (access === 'locked') {
    return (
      <UpgradePrompt
        trigger="progress_insights"
        title="AI insights"
        message="Get a short personal reading of your meals, water and weight. Included with NutriQ Plus and Premium."
      />
    );
  }
  if (access === 'monthLocked') {
    return <UpgradePrompt trigger="progress_reports" title="Monthly insights" message="Month-long insights are part of NutriQ Premium." />;
  }
  return (
    <SectionCard title="AI insights">
      {insights ? (
        <>
          <Text>{insights.summary}</Text>
          {insights.observations.map((o) => (
            <Text key={o}>• {o}</Text>
          ))}
          <Text variant="caption" tone="secondary">
            {insights.disclaimer}
          </Text>
        </>
      ) : (
        <Text tone="secondary">Get a short reading of your {period === 'week' ? 'week' : 'month'}: patterns in meals, water and weight.</Text>
      )}
      <FormError message={state.error} />
      <Button title={insights ? 'Refresh insights' : 'Get insights'} variant="secondary" loading={state.loading} onPress={actions.load} />
    </SectionCard>
  );
}
