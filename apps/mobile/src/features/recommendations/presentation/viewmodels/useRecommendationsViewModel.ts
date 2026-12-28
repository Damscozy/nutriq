import { router } from 'expo-router';
import { useState } from 'react';

import { useAsyncAction } from '@/hooks/useAsyncAction';
import type { FoodSuggestion, MealSlotName, RecommendationSignal } from '@/types/api';

import { emptyReason, reasonsOf, SIGNALS } from '../../domain/usecases/recommendations';
import { useFoodSuggestions, useRecommendationFeedback } from '../queries';

const SLOTS: { slot: MealSlotName; label: string }[] = [
  { slot: 'breakfast', label: 'Breakfast' },
  { slot: 'lunch', label: 'Lunch' },
  { slot: 'dinner', label: 'Dinner' },
  { slot: 'snack', label: 'Snack' },
];

export function useRecommendationsViewModel() {
  const [slot, setSlot] = useState<MealSlotName>('lunch');
  const q = useFoodSuggestions(slot);
  return {
    state: {
      slot,
      slots: SLOTS,
      loading: q.isPending,
      error: q.isError ? q.error : null,
      suggestions: q.data?.suggestions ?? [],
      emptyReason: q.data ? emptyReason(q.data) : '',
    },
    actions: { setSlot, retry: () => void q.refetch(), openPersonalisation: () => router.push('/recommendations/preferences') },
  };
}

export function useSuggestionViewModel(item: FoodSuggestion, slot: MealSlotName) {
  const feedback = useRecommendationFeedback();
  const { error, run } = useAsyncAction();
  const [choosing, setChoosing] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  return {
    state: { reasons: reasonsOf(item), signals: SIGNALS, choosing, done, error },
    actions: {
      openFood: () => router.push({ pathname: '/foods/[id]', params: { id: item.food_id } }),
      choose: () => setChoosing(true),
      close: () => setChoosing(false),
      react: (signal: RecommendationSignal, message: string) =>
        void run(async () => {
          await feedback.mutateAsync({ food_id: item.food_id, signal, slot });
          setDone(message);
          setChoosing(false);
        }),
    },
  };
}
