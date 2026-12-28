import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { usePreferencesStore } from '@/stores/preferences-store';

import { biometrics, screenPrivacy } from '../../di';
import { useSessionStore } from '../state/session-store';

/** Locked when the app opens, and when it comes back after `lockAfterSeconds`, until the owner unlocks it. */
export function useAppLockViewModel() {
  const user = useSessionStore((s) => s.user);
  const on = usePreferencesStore((s) => s.appLock && !!user && s.biometricUserId === user.id);
  const [locked, setLocked] = useState(on);
  const leftAt = useRef<number | null>(null);

  useEffect(() => {
    if (!on) return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background' && !biometrics.isAsking()) leftAt.current = Date.now();
      if (s === 'active' && leftAt.current !== null) {
        if (Date.now() - leftAt.current >= usePreferencesStore.getState().lockAfterSeconds * 1000) setLocked(true);
        leftAt.current = null;
      }
    });
    return () => sub.remove();
  }, [on]);

  // The recent apps list would otherwise show the last page to anyone, locked or not.
  useEffect(() => {
    if (!on) return;
    void screenPrivacy.hide(true);
    return () => void screenPrivacy.hide(false);
  }, [on]);
  return { state: { covered: on && locked }, actions: { unlock: useCallback(() => setLocked(false), []) } };
}

/** Asks once by itself when the lock appears. */
export function useLockScreenViewModel(onUnlock: () => void) {
  const name = useSessionStore((s) => s.user?.first_name);
  const signOut = useSessionStore((s) => s.signOut);
  const unlock = useCallback(async () => {
    if (await biometrics.confirm('Unlock NutriQ')) onUnlock();
  }, [onUnlock]);

  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void unlock();
  }, [unlock]);
  return { state: { name }, actions: { unlock: () => void unlock(), signOut: () => void signOut().then(onUnlock) } };
}
