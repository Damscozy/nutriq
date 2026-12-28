import { Redirect } from 'expo-router';

import { useSecureAccountViewModel } from '../viewmodels/useSecureAccountViewModel';

/** "Was this not you?" in our emails opens this. */
export function SecureAccountScreen() {
  return <Redirect href={useSecureAccountViewModel().state.destination} />;
}
