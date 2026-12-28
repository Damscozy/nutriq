import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { usePreferencesStore } from '@/stores/preferences-store';

import { biometrics } from '../../di';
import { useSessionStore } from '../state/session-store';
import { enableBiometricSignIn } from './biometricSignIn';

const LOCK_DELAYS = [
  { seconds: 0, label: 'Right away' },
  { seconds: 60, label: '1 minute' },
  { seconds: 300, label: '5 minutes' },
  { seconds: 900, label: '15 minutes' },
];

/** Biometric sign-in, app lock and password. */
export function useSecurityViewModel() {
  const user = useSessionStore((s) => s.user);
  const { biometricUserId, appLock, lockAfterSeconds, setSecurity } = usePreferencesStore();
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    void biometrics.label().then(setLabel);
  }, []);
  const biometricOn = !!user && biometricUserId === user.id;

  // Turning protection off asks too: otherwise anyone holding the unlocked phone could remove it.
  const turnOff = async (change: Parameters<typeof setSecurity>[0]) => {
    if (await biometrics.confirm('Change your security settings')) setSecurity(change);
  };
  return {
    state: { signedIn: !!user, label, biometricOn, appLock, lockAfterSeconds, lockDelays: LOCK_DELAYS, hasPassword: !!user?.has_password },
    actions: {
      setBiometric: (on: boolean) => {
        if (user) void (on ? enableBiometricSignIn(user) : turnOff({ biometricUserId: null, appLock: false }));
      },
      setAppLock: (on: boolean) => (on ? setSecurity({ appLock: true }) : void turnOff({ appLock: false })),
      setLockDelay: (seconds: number) => setSecurity({ lockAfterSeconds: seconds }),
      changePassword: () => router.push('/settings/change-password'),
    },
  };
}
