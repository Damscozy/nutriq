import { FormError } from '@/components/forms/FormError';
import { Button, ButtonRow, Card, CardSkeleton, EmptyState, ErrorState, PageHead, Screen, SectionCard, Text } from '@/components/ui';
import { useTheme } from '@/theme';

import { useInferredPreferencesViewModel } from '../viewmodels/useInferredPreferencesViewModel';

export function InferredPreferencesScreen() {
  const { spacing } = useTheme();
  const { state, actions } = useInferredPreferencesViewModel();

  return (
    <Screen>
      <PageHead title="Personalisation" note="What NutriQ learned from how you react to suggestions." field="peach" sticker="target" />
      <Text tone="secondary">
        These guesses only change the order of suggestions. They never override your allergies, diet or the foods you told us you dislike.
      </Text>
      {state.loading ? (
        <CardSkeleton />
      ) : state.loadError ? (
        <ErrorState error={state.loadError} onRetry={actions.retry} />
      ) : state.preferences.length === 0 ? (
        <Card>
          <EmptyState sticker="target" title={state.emptyText} message="React to a few suggested foods and what we learn appears here." />
        </Card>
      ) : (
        state.preferences.map((p) => (
          <Card key={p.id} style={{ gap: spacing.xs }}>
            <Text variant="bodyStrong">{p.title}</Text>
            <Text variant="caption" tone="secondary">
              {p.detail}
            </Text>
            <ButtonRow>
              {p.status !== 'confirmed' ? (
                <Button
                  title="That's right"
                  variant="secondary"
                  onPress={() => actions.answer(p, 'confirmed')}
                />
              ) : null}
              {p.status !== 'rejected' ? (
                <Button
                  title="That's wrong"
                  variant="ghost"
                  onPress={() => actions.answer(p, 'rejected')}
                />
              ) : null}
            </ButtonRow>
          </Card>
        ))
      )}
      <FormError message={state.error} />
      <SectionCard title="Start over">
        <Text tone="secondary">Clears what NutriQ learned and all your reactions to suggestions. Your profile stays as it is.</Text>
        <Button
          title="Clear personalisation"
          variant="secondary"
          onPress={actions.clear}
        />
      </SectionCard>
    </Screen>
  );
}
