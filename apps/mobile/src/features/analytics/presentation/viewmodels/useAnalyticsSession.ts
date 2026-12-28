import { useEffect } from 'react';

import { consentUseCases } from '../../di';
import { useAnalyticsConsent } from '../queries';

/**
 * Sends analytics only while signed in and only once the server confirms the user has not opted out.
 * Signing out or opting out stops collection and drops anything unsent.
 */
export function useAnalyticsSession(signedIn: boolean) {
  const consent = useAnalyticsConsent(signedIn);
  const on = signedIn && consent.data?.enabled === true;
  useEffect(() => consentUseCases.collect(on), [on]);
}
