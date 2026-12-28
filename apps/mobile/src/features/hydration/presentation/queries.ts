import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { addDaysISO } from '@/utils/dates';
import { pendingWaterMl, queueWater, useOutboxStore } from '@/services/outbox/outbox';
import { queryKeys } from '@/services/query/client';

import { hydrationUseCases } from '../di';

export function useHydrationDay(date: string) {
  return useQuery({ queryKey: queryKeys.hydrationDay(date), queryFn: ({ signal }) => hydrationUseCases.day(date, signal) });
}

/** Water logged on `date` that is still waiting to be sent (offline). */
export function usePendingWater(date: string): number {
  return useOutboxStore((s) => pendingWaterMl(s.items, date));
}

export function useLogWater() {
  const qc = useQueryClient();
  return (amountMl: number) => queueWater(qc, amountMl);
}

export function useDeleteWater(date: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => hydrationUseCases.deleteEntry(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.hydrationDay(date) });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useHydrationHistory(to: string, days = 7) {
  const from = addDaysISO(to, -(days - 1));
  return useQuery({ queryKey: queryKeys.hydrationHistory(from, to), queryFn: ({ signal }) => hydrationUseCases.history(from, to, signal) });
}

export function useHydrationRecommendation(enabled = true) {
  return useQuery({
    queryKey: queryKeys.hydrationRecommendation,
    queryFn: ({ signal }) => hydrationUseCases.recommendation(signal),
    enabled,
  });
}

export function useSetWaterTarget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ml: number) => hydrationUseCases.setTarget(ml),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['hydration'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: queryKeys.profile });
    },
  });
}
