import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/services/query/client';

import { feedbackUseCases } from '../di';
import type { CorrectionDraft, FeedbackDraft } from '../domain/usecases/feedback';

export function useMyFeedback() {
  return useQuery({ queryKey: queryKeys.feedback, queryFn: ({ signal }) => feedbackUseCases.mine(signal) });
}

function useSend<V>(fn: (v: V) => Promise<void>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.feedback }) });
}

export const useSendFeedback = () => useSend((d: FeedbackDraft) => feedbackUseCases.send(d));
export const useReportFood = (foodId: string) => useSend((d: CorrectionDraft) => feedbackUseCases.reportFood(foodId, d));
