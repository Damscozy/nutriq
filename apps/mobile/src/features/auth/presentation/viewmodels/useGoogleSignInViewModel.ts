import { useState } from 'react';

import { authUseCases } from '../../di';
import { googleErrorMessage } from '../../domain/usecases/auth';
import { useAuthConfig, useGoogleSignIn } from '../queries';

/** A new Google user is asked to accept the Terms before the account is created. */
export function useGoogleSignInViewModel() {
  const enabled = useAuthConfig().google_enabled;
  const google = useGoogleSignIn();
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [terms, setTerms] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const run = (acceptTerms: boolean, idToken?: string) => {
    setMessage(null);
    google.mutate(
      { acceptTerms, idToken },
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
  return {
    state: { available: enabled && !authUseCases.googleUnavailableReason(), busy: google.isPending, needsTerms: pendingToken !== null, terms, message },
    actions: {
      start: () => run(false),
      setTerms,
      createAccount: () => {
        if (pendingToken) run(true, pendingToken);
      },
    },
  };
}
