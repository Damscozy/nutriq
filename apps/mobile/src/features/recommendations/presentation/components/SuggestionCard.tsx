import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { BottomSheet, Button, Card, Chip, Text, Wrap } from '@/components/ui';
import { Mascot } from '@/components/ui/Mascot';
import { FoodImage } from '@/features/foods/presentation/components/FoodImage';
import { useTheme } from '@/theme';
import type { FoodSuggestion, MealSlotName } from '@/types/api';

import { useSuggestionViewModel } from '../viewmodels/useRecommendationsViewModel';

/** One suggested food, why it was picked, and how the person feels about it. */
export function SuggestionCard({ item, slot }: { item: FoodSuggestion; slot: MealSlotName }) {
  const { spacing } = useTheme();
  const { state, actions } = useSuggestionViewModel(item, slot);
  return (
    <Card style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <FoodImage uri={item.image_url} name={item.name} size={52} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" accessibilityRole="link" onPress={actions.openFood}>
            {item.name}
          </Text>
          <Text tone="secondary" variant="caption">
            {item.serving_description}
          </Text>
        </View>
      </View>
      {state.reasons.map((r) => (
        <Text key={r.code} variant="caption" tone={r.against ? 'secondary' : undefined}>
          {`• ${r.text}`}
        </Text>
      ))}
      {state.done ? (
        <Text tone="primary" variant="caption">
          {state.done}
        </Text>
      ) : (
        <Button title="Tell us what you think" variant="secondary" size="sm" fullWidth={false} style={{ marginTop: spacing.xs }} onPress={actions.choose} />
      )}
      {state.choosing ? (
        <BottomSheet visible onClose={actions.close} title={item.name} stands={<Mascot size={104} mood="happy" />}>
          <Text tone="secondary">What do you think of it?</Text>
          <Wrap>
            {state.signals.map((s) => (
              <Chip key={s.signal} label={s.label} onPress={() => actions.react(s.signal, s.done)} />
            ))}
          </Wrap>
          <FormError message={state.error} />
        </BottomSheet>
      ) : null}
    </Card>
  );
}
