import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/services/query/client';
import type { MealSlotName, RecommendationFeedbackInput } from '@/types/api';

import { recommendationUseCases } from '../di';
import type { PreferenceAnswer } from '../domain/repositories/RecommendationRepository';

export function useFoodSuggestions(slot: MealSlotName) {
  return useQuery({ queryKey: queryKeys.recommendations(slot), queryFn: ({ signal }) => recommendationUseCases.foods(slot, signal) });
}

/** Records a reaction to a suggestion, then refreshes suggestions and learned preferences. */
export function useRecommendationFeedback() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: RecommendationFeedbackInput) => recommendationUseCases.react(input),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['recommendations'] }),
  });
}

export function useInferredPreferences() {
  return useQuery({ queryKey: queryKeys.inferredPreferences, queryFn: ({ signal }) => recommendationUseCases.learned(signal) });
}

export function useSetPreferenceStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (answer: PreferenceAnswer) => recommendationUseCases.answer(answer),
    onSuccess: (data) => {
      qc.setQueryData(queryKeys.inferredPreferences, data);
      void qc.invalidateQueries({ queryKey: ['recommendations', 'foods'] });
    },
  });
}

export function useResetPersonalisation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => recommendationUseCases.reset(),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['recommendations'] }),
  });
}
