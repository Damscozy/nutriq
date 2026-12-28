import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Screen } from '@/components/ui/Screen';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { errorMessage } from '@/core/domain/errors';
import { useTheme } from '@/theme';
import type { FoodSuggestion, MealSlotName, RecommendationSignal } from '@/types/api';

import { useFoodSuggestions, useRecommendationFeedback } from '../queries';

const SLOTS: { slot: MealSlotName; label: string }[] = [
  { slot: 'breakfast', label: 'Breakfast' },
  { slot: 'lunch', label: 'Lunch' },
  { slot: 'dinner', label: 'Dinner' },
  { slot: 'snack', label: 'Snack' },
];

export const SIGNALS: { signal: RecommendationSignal; label: string; done: string }[] = [
  { signal: 'like', label: 'Like', done: 'Got it, we will suggest more like this.' },
  { signal: 'dislike', label: 'Not for me', done: 'We will stop suggesting this.' },
  { signal: 'not_interested', label: 'Not now', done: 'Hidden for 30 days.' },
  { signal: 'too_expensive', label: 'Too expensive', done: 'We will suggest it less often.' },
  { signal: 'too_difficult', label: 'Too hard to make', done: 'We will suggest it less often.' },
  { signal: 'unavailable_locally', label: 'Not available here', done: 'Hidden for 90 days.' },
  { signal: 'eaten_recently', label: 'Had it recently', done: 'We will suggest it less for two weeks.' },
];

function SuggestionCard({ item, slot }: { item: FoodSuggestion; slot: MealSlotName }) {
  const { spacing } = useTheme();
  const feedback = useRecommendationFeedback();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = async (signal: RecommendationSignal, message: string) => {
    setError(null);
    try {
      await feedback.mutateAsync({ food_id: item.food_id, signal, slot });
      setDone(message);
      setOpen(false);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Card style={{ gap: spacing.xs }}>
      <Text
        variant="bodyStrong"
        accessibilityRole="link"
        onPress={() => router.push({ pathname: '/foods/[id]', params: { id: item.food_id } })}>
        {item.name}
      </Text>
      <Text tone="secondary" variant="caption">
        {item.serving_description}
      </Text>
      {item.reasons
        .filter((r) => r.weight > 0)
        .map((r) => (
          <Text key={r.code} variant="caption">
            {`• ${r.text}`}
          </Text>
        ))}
      {item.reasons
        .filter((r) => r.weight < 0)
        .map((r) => (
          <Text key={r.code} variant="caption" tone="secondary">
            {`• ${r.text}`}
          </Text>
        ))}
      {done ? (
        <Text tone="primary" variant="caption">
          {done}
        </Text>
      ) : open ? (
        <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
          {SIGNALS.map((s) => (
            <Chip key={s.signal} label={s.label} onPress={() => void send(s.signal, s.done)} />
          ))}
        </View>
      ) : (
        <Button title="Tell us what you think" variant="ghost" onPress={() => setOpen(true)} />
      )}
      <FormError message={error} />
    </Card>
  );
}

export function RecommendationsScreen() {
  const { spacing } = useTheme();
  const [slot, setSlot] = useState<MealSlotName>('lunch');
  const q = useFoodSuggestions(slot);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Suggested foods' }} />
      <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }} accessibilityRole="tablist">
        {SLOTS.map((s) => (
          <Chip key={s.slot} label={s.label} selected={slot === s.slot} onPress={() => setSlot(s.slot)} />
        ))}
      </View>
      <Text tone="secondary" variant="caption">
        Suggestions only include foods that fit your allergies and diet. Each one says why it was picked.
      </Text>
      {q.isPending ? (
        <CardSkeleton />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.suggestions.length === 0 ? (
        <EmptyState
          title="No suggestions yet"
          message={
            q.data.filtered.safety > 0
              ? `We left out ${q.data.filtered.safety} foods because they may not be safe for your allergies or diet, or their allergen data is incomplete. We would rather suggest nothing than guess.`
              : 'Try another meal, or clear some of your feedback in personalisation settings.'
          }
          actionLabel="Personalisation settings"
          onAction={() => router.push('/recommendations/preferences')}
        />
      ) : (
        q.data.suggestions.map((s) => <SuggestionCard key={s.food_id} item={s} slot={slot} />)
      )}
      <Button title="What we have learned about you" variant="secondary" onPress={() => router.push('/recommendations/preferences')} />
    </Screen>
  );
}
