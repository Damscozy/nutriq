import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/theme';

import { useBiometricSignInViewModel } from '../viewmodels/useBiometricSignInViewModel';

/** "Sign in with Face ID", for someone who signed out here with biometric sign-in on. Shows nothing otherwise. */
export function BiometricSignIn() {
  const { spacing } = useTheme();
  const { state, actions } = useBiometricSignInViewModel();
  const { login, error } = state;
  if (!login && !error) return null;
  return (
    <View style={{ gap: spacing.sm }}>
      <FormError message={error} />
      {login ? <Button title={`${login.name}, sign in with ${login.label}`} variant="secondary" loading={state.busy} onPress={actions.signIn} /> : null}
    </View>
  );
}
