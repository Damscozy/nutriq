import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';

import { useAnalyticsSession } from '@/features/analytics/presentation/viewmodels/useAnalyticsSession';
import { sessionUseCases } from '@/features/auth/di';
import { routeFor, useSessionStore } from '@/features/auth/presentation/state/session-store';
import { useUpdateNotice } from '@/features/updates/presentation/viewmodels/useUpdateNotice';
import { usePreferencesStore } from '@/stores/preferences-store';

import { useScreenTracking } from './useScreenTracking';

/** Which part of the app is open to this person, and what runs for as long as the app is open. */
export function useRootViewModel() {
  const status = useSessionStore((s) => s.status);
  const user = useSessionStore((s) => s.user);
  const route = routeFor(status, user);
  useAnalyticsSession(route === 'app' || route === 'onboarding' || route === 'verify-email');
  useUpdateNotice();
  useScreenTracking();

  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  useEffect(() => (status === 'signedIn' ? sessionUseCases.keepFresh() : undefined), [status]);

  // The app lock is a preference: showing the app before it is loaded would show it unlocked.
  const [prefsLoaded, setPrefsLoaded] = useState(() => usePreferencesStore.persist.hasHydrated());
  useEffect(() => usePreferencesStore.persist.onFinishHydration(() => setPrefsLoaded(true)), []);

  return { state: { route, loading: route === 'restoring' || !prefsLoaded } };
}
