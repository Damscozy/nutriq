import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { errorMessage } from '@/core/domain/errors';
import { useIsOnline } from '@/stores/network-store';

import { useMeal, useMealAction, usePatchMeal, useSubstitute, useSubstitutes } from '../queries';

export function useMealDetailViewModel() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useMeal(id);
  const act = useMealAction();
  const patch = usePatchMeal();
  const online = useIsOnline();
  const [swapping, setSwapping] = useState<string | null>(null);
  const meal = query.data;
  return {
    state: {
      meal,
      loading: query.isPending,
      error: query.error,
      online,
      /** The food whose replacements are open. */
      swapping,
      hasEstimates: meal?.items.some((i) => i.verification_status !== 'verified') ?? false,
      savingFavourite: patch.isPending,
      favouriteError: patch.error ? errorMessage(patch.error) : null,
    },
    actions: {
      retry: () => void query.refetch(),
      complete: () => act(id, 'complete'),
      skip: () => act(id, 'skip'),
      undo: () => act(id, 'reset'),
      toggleSwap: (itemId: string) => setSwapping((s) => (s === itemId ? null : itemId)),
      closeSwap: () => setSwapping(null),
      toggleFavourite: () => patch.mutate({ mealId: id, patch: { is_favourite: !meal?.is_favourite } }),
    },
  };
}

export function useSubstituteViewModel(mealId: string, itemId: string, onDone: () => void) {
  const query = useSubstitutes(mealId, itemId);
  const substitute = useSubstitute(mealId);
  return {
    state: {
      loading: query.isPending,
      loadError: query.isError ? query.error : null,
      choices: query.data ?? [],
      matchedOn: query.data?.[0]?.match_basis === 'protein' ? 'protein' : 'calories',
      saveError: substitute.error ? errorMessage(substitute.error) : null,
    },
    actions: {
      retry: () => void query.refetch(),
      choose: (foodId: string) => substitute.mutate({ itemId, foodId }, { onSuccess: onDone }),
    },
  };
}
