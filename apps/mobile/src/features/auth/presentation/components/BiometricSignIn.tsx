import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button } from '@/components/ui/Button';
import { errorMessage } from '@/core/domain/errors';
import { savedLoginStorage } from '@/services/storage/secure-tokens';
import { useTheme } from '@/theme';
import { biometricLabel, confirmBiometrics } from '../../data/datasources/biometrics';
import { useSessionStore } from '../state/session-store';

/** "Sign in with Face ID", for someone who signed out here with biometric sign-in on. Shows nothing otherwise. */
export function BiometricSignIn() {
  const { spacing } = useTheme();
  const signIn = useSessionStore((s) => s.signInWithSavedLogin);
  const [login, setLogin] = useState<{ label: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([savedLoginStorage.load(), biometricLabel()]).then(([saved, label]) => {
      if (active && saved && label) setLogin({ label, name: saved.first_name });
    });
    return () => {
      active = false;
    };
  }, []);

  const press = async () => {
    setError(null);
    if (!(await confirmBiometrics('Sign in to NutriQ'))) return;
    setBusy(true);
    try {
      await signIn();
    } catch (e) {
      setError(errorMessage(e));
      if (!(await savedLoginStorage.load())) setLogin(null);
    } finally {
      setBusy(false);
    }
  };

  if (!login && !error) return null;
  return (
    <View style={{ gap: spacing.sm }}>
      <FormError message={error} />
      {login ? <Button title={`${login.name}, sign in with ${login.label}`} variant="secondary" loading={busy} onPress={() => void press()} /> : null}
    </View>
  );
}
