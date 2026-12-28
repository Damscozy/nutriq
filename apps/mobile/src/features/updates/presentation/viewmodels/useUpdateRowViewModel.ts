import Constants from 'expo-constants';
import { useUpdates } from 'expo-updates';
import { useState } from 'react';

import { updateUseCases } from '../../di';
import { CHECK_TEXT, type UpdateCheck } from '../../domain/usecases/updates';

/** The "App updates" row: what to say, whether a restart is due, and the check itself. */
export function useUpdateRowViewModel() {
  const { isUpdatePending, isChecking, isDownloading, currentlyRunning } = useUpdates();
  const [result, setResult] = useState<UpdateCheck | null>(null);
  const busy = isChecking || isDownloading;
  // When the running code was published, if it came as an update after the app was installed.
  const updatedAt = currentlyRunning.isEmbeddedLaunch ? null : currentlyRunning.createdAt;
  const updated = updatedAt ? `, updated ${updatedAt.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : '';
  const outcome = isUpdatePending ? 'ready' : result;
  const message = isDownloading ? 'Downloading the new version…' : isChecking ? 'Checking…' : outcome ? CHECK_TEXT[outcome] : null;
  return {
    state: {
      subtitle: message ?? `Version ${Constants.expoConfig?.version ?? ''}${updated}`,
      action: isUpdatePending ? 'Restart' : busy ? 'Checking…' : 'Check',
      busy,
    },
    actions: { press: async () => (isUpdatePending ? updateUseCases.restart() : setResult(await updateUseCases.check())) },
  };
}
