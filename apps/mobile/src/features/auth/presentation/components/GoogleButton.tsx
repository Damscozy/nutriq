import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';
import { Divider } from './Divider';
import { TermsCheckbox } from './TermsCheckbox';
import { useGoogleSignInViewModel } from '../viewmodels/useGoogleSignInViewModel';

/**
 * "Continue with Google", with the "or" line above it. Shows nothing when the server or this build is not set up for
 * it. A new Google user is asked to accept the Terms here before the account is created.
 */
export function GoogleButton() {
  const { spacing } = useTheme();
  const { state, actions } = useGoogleSignInViewModel();
  if (!state.available) return null;
  return (
    <View style={{ gap: spacing.sm }}>
      <Divider label="or" />
      <Button
        title="Continue with Google"
        variant="secondary"
        icon={<Text variant="bodyStrong">G</Text>}
        loading={state.busy}
        onPress={actions.start}
      />
      {state.needsTerms ? (
        <View style={{ gap: spacing.sm }}>
          <Text>This Google account is new to NutriQ. Accept the terms to create your account.</Text>
          <TermsCheckbox checked={state.terms} onChange={actions.setTerms} />
          <Button title="Create account with Google" disabled={!state.terms} loading={state.busy} onPress={actions.createAccount} />
        </View>
      ) : null}
      <FormError message={state.message} />
    </View>
  );
}
