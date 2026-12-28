import { FormError } from '@/components/forms/FormError';
import { Button, Card, Chip, Text, Wrap } from '@/components/ui';
import { useTheme } from '@/theme';
import type { FoodSuggestion, MealSlotName } from '@/types/api';

import { useSuggestionViewModel } from '../viewmodels/useRecommendationsViewModel';

/** One suggested food, why it was picked, and how the person feels about it. */
export function SuggestionCard({ item, slot }: { item: FoodSuggestion; slot: MealSlotName }) {
  const { spacing } = useTheme();
  const { state, actions } = useSuggestionViewModel(item, slot);
  return (
    <Card style={{ gap: spacing.xs }}>
      <Text variant="bodyStrong" accessibilityRole="link" onPress={actions.openFood}>
        {item.name}
      </Text>
      <Text tone="secondary" variant="caption">
        {item.serving_description}
      </Text>
      {state.reasons.map((r) => (
        <Text key={r.code} variant="caption" tone={r.against ? 'secondary' : undefined}>
          {`• ${r.text}`}
        </Text>
      ))}
      {state.done ? (
        <Text tone="primary" variant="caption">
          {state.done}
        </Text>
      ) : state.choosing ? (
        <Wrap>
          {state.signals.map((s) => (
            <Chip key={s.signal} label={s.label} onPress={() => actions.react(s.signal, s.done)} />
          ))}
        </Wrap>
      ) : (
        <Button title="Tell us what you think" variant="ghost" onPress={actions.choose} />
      )}
      <FormError message={state.error} />
    </Card>
  );
}
