import type { ConsentRepository } from '../repositories/ConsentRepository';

export function createConsentUseCases(repo: ConsentRepository) {
  return {
    get: (signal?: AbortSignal) => repo.get(signal),
    set: (enabled: boolean) => {
      // Stop immediately on opt-out, before the server answers.
      if (!enabled) repo.stopCollecting();
      return repo.set(enabled);
    },
    /** Collects only while `allowed`. Returns the way to stop. */
    collect: (allowed: boolean): (() => void) => {
      if (allowed) repo.startCollecting();
      else repo.stopCollecting();
      return () => repo.stopCollecting();
    },
  };
}
