import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { addDaysISO } from '@/utils/dates';
import { pendingWeights, queueWeight, useOutboxStore } from '@/services/outbox/outbox';
import { queryKeys } from '@/services/query/client';
import { useShallow } from 'zustand/react/shallow';

import { progressUseCases } from '../di';
import type { Period } from '../domain/repositories/ProgressRepository';

export function useProgressSummary(period: Period, end: string) {
  return useQuery({ queryKey: queryKeys.progressSummary(period, end), queryFn: ({ signal }) => progressUseCases.summary(period, end, signal) });
}

export function useWeights(to: string, days = 90) {
  const from = addDaysISO(to, -days);
  return useQuery({ queryKey: queryKeys.weights(from, to), queryFn: ({ signal }) => progressUseCases.weights(from, to, signal) });
}

export function usePendingWeights() {
  return useOutboxStore(useShallow((s) => pendingWeights(s.items)));
}

export function useLogWeight() {
  const qc = useQueryClient();
  return (kg: number, note?: string) => queueWeight(qc, kg, new Date(), note);
}

export function useDeleteWeight() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => progressUseCases.deleteWeight(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['progress'] }),
  });
}

/** AI observations; a 503 AI_NOT_CONFIGURED error is shown as "not available on this server". */
export function useInsights() {
  return useMutation({ mutationFn: (period: Period) => progressUseCases.insights(period) });
}
