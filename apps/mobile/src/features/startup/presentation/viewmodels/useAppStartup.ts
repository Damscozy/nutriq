import { useEffect } from 'react';

import { useSessionStore } from '@/features/auth/presentation/state/session-store';
import { startOutbox } from '@/services/outbox/outbox';
import { queryClient, startQueryEnvironment } from '@/services/query/client';

/** Runs once when the app opens: watches the connection, sends what was saved offline and restores the session. */
export function useAppStartup() {
  const restore = useSessionStore((s) => s.restore);
  useEffect(() => {
    const stop = startQueryEnvironment();
    const stopOutbox = startOutbox(queryClient);
    void restore();
    return () => {
      stopOutbox();
      stop();
    };
  }, [restore]);
}
