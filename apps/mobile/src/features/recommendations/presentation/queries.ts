import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { recommendationsApi } from '@/services/api/endpoints';
import { queryKeys } from '@/services/query/client';
import type { InferredPreference, MealSlotName, RecommendationFeedbackInput } from '@/types/api';

export function useFoodSuggestions(slot: MealSlotName) {
  return useQuery({
    queryKey: queryKeys.recommendations(slot),
    queryFn: ({ signal }) => recommendationsApi.foods(slot, { signal }),
  });
}

/** Records a reaction to a suggestion, then refreshes suggestions and learned preferences. */
export function useRecommendationFeedback() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: RecommendationFeedbackInput) => recommendationsApi.feedback(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['recommendations'] });
    },
  });
}

export function useInferredPreferences() {
  return useQuery({
    queryKey: queryKeys.inferredPreferences,
    queryFn: ({ signal }) => recommendationsApi.preferences({ signal }),
  });
}

export function useSetPreferenceStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Pick<InferredPreference, 'dimension' | 'key' | 'status'>) => recommendationsApi.setPreference(body),
    onSuccess: (data) => {
      qc.setQueryData(queryKeys.inferredPreferences, data);
      void qc.invalidateQueries({ queryKey: ['recommendations', 'foods'] });
    },
  });
}

/** Forgets learned preferences and suggestion feedback. Explicit profile preferences stay. */
export function useResetPersonalisation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => recommendationsApi.reset(),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['recommendations'] }),
  });
}
