import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';

import { queryKeys } from '@/services/query/client';
import type { ExperimentAssignment } from '@/types/api';

import { experimentUseCases } from '../di';
import { assignmentFor, flagOn } from '../domain/usecases/experiments';

/** Flags and experiment assignments for the signed-in user. */
export function useFlags() {
  return useQuery({
    queryKey: queryKeys.flags,
    queryFn: ({ signal }) => experimentUseCases.evaluate(signal),
    staleTime: 5 * 60_000,
  });
}

export function useFeatureFlag(key: string): boolean {
  return flagOn(useFlags().data, key);
}

/**
 * The user's variant for an experiment. Pass `exposeWhen` true once the user actually sees the experience; the
 * exposure is then recorded once (only enrolled users of running experiments are counted).
 */
export function useExperiment(key: string, exposeWhen = false): ExperimentAssignment {
  const assignment = assignmentFor(useFlags().data, key);
  const shouldExpose = exposeWhen && assignment.enrolled && assignment.status === 'running';
  useEffect(() => {
    if (shouldExpose) experimentUseCases.expose(key);
  }, [key, shouldExpose]);
  return assignment;
}

/** Records a conversion for a declared metric. */
export function useExperimentConversion(key: string) {
  const { enrolled } = assignmentFor(useFlags().data, key);
  return useCallback(
    (metric: string, idempotencyKey: string, value?: number) =>
      enrolled ? experimentUseCases.convert(key, metric, idempotencyKey, value) : Promise.resolve({ recorded: false }),
    [enrolled, key],
  );
}
