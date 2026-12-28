import { Button, CardSkeleton, Chip, EmptyState, ErrorState, PageHead, Screen, Wrap } from '@/components/ui';

import { SuggestionCard } from '../components/SuggestionCard';
import { useRecommendationsViewModel } from '../viewmodels/useRecommendationsViewModel';

export function RecommendationsScreen() {
  const { state, actions } = useRecommendationsViewModel();
  const { slot, suggestions } = state;

  return (
    <Screen>
      <PageHead title="Suggested foods" note="Only foods that fit your allergies and diet. Each one says why it was picked." field="peach" sticker="heart" />
      <Wrap accessibilityRole="tablist">
        {state.slots.map((s) => (
          <Chip key={s.slot} label={s.label} selected={slot === s.slot} onPress={() => actions.setSlot(s.slot)} />
        ))}
      </Wrap>
      {state.loading ? (
        <CardSkeleton />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={actions.retry} />
      ) : suggestions.length === 0 ? (
        <EmptyState
          title="No suggestions yet"
          message={state.emptyReason}
          actionLabel="Personalisation settings"
          onAction={actions.openPersonalisation}
        />
      ) : (
        suggestions.map((s) => <SuggestionCard key={s.food_id} item={s} slot={slot} />)
      )}
      <Button title="What we have learned about you" variant="secondary" onPress={actions.openPersonalisation} />
    </Screen>
  );
}
