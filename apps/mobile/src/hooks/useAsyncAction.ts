import { useState } from 'react';

import { errorMessage } from '@/core/domain/errors';

/** Runs actions one at a time and keeps the last failure as a message to show. Resolves true when the action worked. */
export function useAsyncAction() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>): Promise<boolean> => {
    setError(null);
    setBusy(true);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { error, setError, busy, run };
}
