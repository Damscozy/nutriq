import { ApiError } from '@/core/domain/errors';

import type { FieldErrors, OnboardingAnswers } from '../models/onboarding';
import type { OnboardingRepository } from '../repositories/OnboardingRepository';
import { normaliseServerErrors, stepBody } from './steps';

const FALLBACK = 'Something went wrong. Please try again.';

export type SaveOutcome = { kind: 'saved' } | { kind: 'offline' } | { kind: 'invalid'; errors: FieldErrors } | { kind: 'failed'; message: string };
export type SyncOutcome = { kind: 'saved' } | { kind: 'offline' } | { kind: 'rejected'; message: string };

export function createOnboardingUseCases(repo: OnboardingRepository) {
  return {
    load: (signal?: AbortSignal) => repo.load(signal),

    /** Saves the step the person is on. `offline` means the answers must be kept on the device. */
    async saveStep(step: number, answers: OnboardingAnswers, opts?: { skip?: boolean }): Promise<SaveOutcome> {
      try {
        await repo.saveStep(step, opts?.skip ? {} : stepBody(step, answers));
        return { kind: 'saved' };
      } catch (e) {
        if (!(e instanceof ApiError)) return { kind: 'failed', message: FALLBACK };
        if (e.isNetwork) return { kind: 'offline' };
        if (e.status === 422 && Object.keys(e.details).length > 0) return { kind: 'invalid', errors: normaliseServerErrors(e.details) };
        return { kind: 'failed', message: e.userMessage };
      }
    },

    /** Pushes a step that was only on this device. `rejected` means the person must fix it. */
    async syncStep(step: number, answers: OnboardingAnswers): Promise<SyncOutcome> {
      try {
        await repo.saveStep(step, stepBody(step, answers));
        return { kind: 'saved' };
      } catch (e) {
        if (e instanceof ApiError && e.isNetwork) return { kind: 'offline' };
        return { kind: 'rejected', message: e instanceof ApiError ? e.message : 'This step could not be saved.' };
      }
    },

    complete: () => repo.complete(),
  };
}

/** What to show when the server refuses to complete onboarding; `errors` only when it named the answers. */
export function completionFailure(err: unknown): { message: string; errors?: FieldErrors } {
  if (!(err instanceof ApiError)) return { message: FALLBACK };
  if (err.status !== 422) return { message: err.userMessage };
  return { message: err.message || 'Some answers need another look.', errors: normaliseServerErrors(err.details) };
}
