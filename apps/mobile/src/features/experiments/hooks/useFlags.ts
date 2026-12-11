import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';

import { experimentsApi } from '@/services/api/endpoints';
import { queryKeys } from '@/services/query/client';
import type { ExperimentAssignment } from '@/types/api';

const CONTROL: ExperimentAssignment = { variant: 'control', enrolled: false, status: 'running' };

/**
 * Flags and experiment assignments for the signed-in user. Evaluated on the server; the app never picks its own
 * variant. Until the first answer arrives (or offline with nothing cached) every flag is off and every experiment
 * shows control, so a slow network never exposes an unreleased feature.
 */
export function useFlags() {
  return useQuery({
    queryKey: queryKeys.flags,
    queryFn: ({ signal }) => experimentsApi.evaluate({ signal }),
    staleTime: 5 * 60_000,
  });
}

export function useFeatureFlag(key: string): boolean {
  const { data } = useFlags();
  return data?.flags[key] ?? false;
}

// Exposures are sent once per experiment per app session.
const exposed = new Set<string>();

/** Test helper. */
export function resetExposuresForTest() {
  exposed.clear();
}

/**
 * The user's variant for an experiment. Pass `exposeWhen` true once the user actually sees the experience; the
 * exposure is then recorded once (only enrolled users of running experiments are counted).
 */
export function useExperiment(key: string, exposeWhen = false): ExperimentAssignment {
  const { data } = useFlags();
  const assignment = data?.experiments[key] ?? CONTROL;
  const shouldExpose = exposeWhen && assignment.enrolled && assignment.status === 'running';
  useEffect(() => {
    if (!shouldExpose || exposed.has(key)) return;
    exposed.add(key);
    experimentsApi.exposure(key).catch(() => exposed.delete(key));
  }, [key, shouldExpose]);
  return assignment;
}

/** Records a conversion for a declared metric. The idempotency key makes retries safe. */
export function useExperimentConversion(key: string) {
  const { data } = useFlags();
  const enrolled = data?.experiments[key]?.enrolled ?? false;
  return useCallback(
    (metric: string, idempotencyKey: string, value?: number) => {
      if (!enrolled) return Promise.resolve({ recorded: false });
      return experimentsApi.conversion(key, { metric, idempotency_key: idempotencyKey, ...(value != null ? { value } : {}) });
    },
    [enrolled, key],
  );
}
