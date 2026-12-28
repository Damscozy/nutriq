import { useEffect, useState } from 'react';

import { errorMessage } from '@/core/domain/errors';

import { biometrics, sessionUseCases } from '../../di';
import { useSessionStore } from '../state/session-store';

/** For someone who signed out here with biometric sign-in on. `login` is null for everyone else. */
export function useBiometricSignInViewModel() {
  const signIn = useSessionStore((s) => s.signInWithSavedLogin);
  const [login, setLogin] = useState<{ label: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([sessionUseCases.savedLoginName(), biometrics.label()]).then(([name, label]) => {
      if (active && name !== null && label) setLogin({ label, name });
    });
    return () => {
      active = false;
    };
  }, []);

  const start = async () => {
    setError(null);
    if (!(await biometrics.confirm('Sign in to NutriQ'))) return;
    setBusy(true);
    try {
      await signIn();
    } catch (e) {
      setError(errorMessage(e));
      if ((await sessionUseCases.savedLoginName()) === null) setLogin(null);
    } finally {
      setBusy(false);
    }
  };
  return { state: { login, busy, error }, actions: { signIn: () => void start() } };
}
