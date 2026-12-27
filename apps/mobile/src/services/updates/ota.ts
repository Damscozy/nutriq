import * as Updates from 'expo-updates';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

export type UpdateCheck = 'ready' | 'current' | 'unsupported' | 'failed';

/** Looks for a new version of the app's code and downloads it. It is used after the next restart. */
export async function checkForUpdate(): Promise<UpdateCheck> {
  if (__DEV__ || !Updates.isEnabled) return 'unsupported';
  try {
    if (!(await Updates.checkForUpdateAsync()).isAvailable) return 'current';
    const got = await Updates.fetchUpdateAsync();
    return got.isNew || got.isRollBackToEmbedded ? 'ready' : 'current';
  } catch {
    return 'failed';
  }
}

const HOUR = 60 * 60 * 1000;

/** Checks again when the person comes back to the app. The phone's own check already runs on every start. */
export function useUpdateOnReturn() {
  useEffect(() => {
    let last = Date.now();
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || Date.now() - last < HOUR) return;
      last = Date.now();
      void checkForUpdate();
    });
    return () => sub.remove();
  }, []);
}

const RESULT: Record<UpdateCheck, string> = {
  ready: 'A new version is ready.',
  current: 'You have the latest version.',
  unsupported: 'This build can’t update itself. Install the newest app instead.',
  failed: 'We couldn’t check for updates. Try again when you’re online.',
};

/** The state behind the "App updates" row: what to say, whether a restart is due, and the check itself. */
export function useAppUpdate() {
  const { isUpdatePending, isChecking, isDownloading, currentlyRunning } = Updates.useUpdates();
  const [result, setResult] = useState<UpdateCheck | null>(null);
  const busy = isChecking || isDownloading;
  return {
    ready: isUpdatePending,
    busy,
    message: isDownloading ? 'Downloading the new version…' : isChecking ? 'Checking…' : isUpdatePending ? RESULT.ready : result ? RESULT[result] : null,
    /** When the running code was published, if it came as an update after the app was installed. */
    updatedAt: currentlyRunning.isEmbeddedLaunch ? null : (currentlyRunning.createdAt ?? null),
    check: async () => setResult(await checkForUpdate()),
    restart: () => Updates.reloadAsync(),
  };
}
