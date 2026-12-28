import { useState } from 'react';
import { View } from 'react-native';

import { FormError } from '@/components/forms/FormError';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { ApiError } from '@/core/domain/errors';
import { useTheme } from '@/theme';
import { useAuthConfig, useGoogleSignIn } from '../queries';
import { googleUnavailableReason } from '../../data/datasources/google';
import { Divider } from './Divider';
import { TermsCheckbox } from './TermsCheckbox';

function googleErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'NOT_CONFIGURED') return 'Google sign-in is not set up on the server yet.';
    if (e.code === 'INVALID_CREDENTIALS') return 'Google sign-in could not be verified. Please try again.';
    return e.message && e.status === 422 ? e.message : e.userMessage;
  }
  return 'Google sign-in failed. Please try again.';
}

/**
 * "Continue with Google", with the "or" line above it. Shows nothing when the server or this build is not set up for
 * it. A new Google user is asked to accept the Terms here before the account is created.
 */
export function GoogleButton() {
  const { spacing } = useTheme();
  const { config } = useAuthConfig();
  const google = useGoogleSignIn();
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [terms, setTerms] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const run = (accept: boolean, idToken?: string) => {
    setMessage(null);
    google.mutate(
      { acceptTerms: accept, idToken },
      {
        onSuccess: (o) => {
          if (o.kind === 'needsTerms') setPendingToken(o.idToken);
          else if (o.kind === 'unavailable') setMessage(o.message);
          else if (o.kind === 'signedIn') setPendingToken(null);
        },
        onError: (e) => {
          setPendingToken(null);
          setMessage(googleErrorMessage(e));
        },
      },
    );
  };

  if (googleUnavailableReason() || !config.google_enabled) return null;
  return (
    <View style={{ gap: spacing.sm }}>
      <Divider label="or" />
      <Button
        title="Continue with Google"
        variant="secondary"
        icon={<Text variant="bodyStrong">G</Text>}
        loading={google.isPending}
        onPress={() => run(false)}
      />
      {pendingToken ? (
        <View style={{ gap: spacing.sm }}>
          <Text>This Google account is new to NutriQ. Accept the terms to create your account.</Text>
          <TermsCheckbox checked={terms} onChange={setTerms} />
          <Button title="Create account with Google" disabled={!terms} loading={google.isPending} onPress={() => run(true, pendingToken)} />
        </View>
      ) : null}
      <FormError message={message} />
    </View>
  );
}
