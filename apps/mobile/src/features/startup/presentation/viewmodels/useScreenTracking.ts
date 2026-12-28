import { useSegments } from 'expo-router';
import { useEffect } from 'react';

import { noScreenOpen, screenName, screenOpened } from '@/services/analytics/screens';

/** Reports each screen as it opens. Onboarding is one route with several steps, so it reports its own. */
export function useScreenTracking(): void {
  const segments: readonly string[] = useSegments();
  const name = screenName(segments);
  // No segments: the session is still being restored.
  const group = segments[0] ?? '(auth)';
  useEffect(() => {
    if (group === '(auth)') noScreenOpen();
    else if (group !== '(onboarding)') screenOpened(name);
  }, [name, group]);
}
