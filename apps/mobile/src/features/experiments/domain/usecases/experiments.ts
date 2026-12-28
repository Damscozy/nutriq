import type { ExperimentAssignment, FlagEvaluation, RecordedResult } from '@/types/api';

import type { ExperimentRepository } from '../repositories/ExperimentRepository';

const CONTROL: ExperimentAssignment = { variant: 'control', enrolled: false, status: 'running' };

/** Until the server answers every flag is off, so a slow network never exposes an unreleased feature. */
export const flagOn = (e: FlagEvaluation | undefined, key: string): boolean => e?.flags[key] ?? false;

/** App features the admin dashboard can switch off (flags named `feature.*`). */
export type AppFeature = 'assistant' | 'recommendations' | 'households' | 'auto_paywall';

/** The opposite default from flagOn: these are released, so they stay on unless the server says they are off. */
export const featureOn = (e: FlagEvaluation | undefined, feature: AppFeature): boolean => e?.flags[`feature.${feature}`] ?? true;

/** Until the server answers every experiment shows control. */
export const assignmentFor = (e: FlagEvaluation | undefined, key: string): ExperimentAssignment => e?.experiments[key] ?? CONTROL;

export function createExperimentUseCases(repo: ExperimentRepository) {
  // Exposures are sent once per experiment per app session.
  const exposed = new Set<string>();
  return {
    evaluate: (signal?: AbortSignal) => repo.evaluate(signal),
    expose(key: string): void {
      if (exposed.has(key)) return;
      exposed.add(key);
      repo.recordExposure(key).catch(() => exposed.delete(key));
    },
    /** The idempotency key makes retries safe. */
    convert: (key: string, metric: string, idempotencyKey: string, value?: number): Promise<RecordedResult> =>
      repo.recordConversion(key, { metric, idempotency_key: idempotencyKey, ...(value != null ? { value } : {}) }),
    /** Test helper. */
    forgetExposures: () => exposed.clear(),
  };
}
