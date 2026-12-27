import * as Updates from 'expo-updates';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { toast } from '@/components/ui/Toast';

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

/** Says on any screen that a new version is downloaded, and looks for one each time the person comes back. The phone's own check runs on every start. */
export function useUpdateNotice() {
  const { isUpdatePending } = Updates.useUpdates();
  useEffect(() => {
    if (!isUpdatePending) return;
    toast({
      title: 'Update available',
      message: 'A new version is ready. Restart NutriQ to use it.',
      icon: 'phone',
      field: 'sky',
      action: 'Restart',
      onAction: () => void Updates.reloadAsync(),
    });
  }, [isUpdatePending]);
  useEffect(() => {
    let checking = false;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || checking) return;
      checking = true;
      void checkForUpdate().finally(() => (checking = false));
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
