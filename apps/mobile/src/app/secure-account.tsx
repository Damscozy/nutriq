import { Redirect } from 'expo-router';

import { useSessionStore } from '@/stores/session-store';

/** "Was this not you?" in our emails opens this. Which page can help depends on whether this phone is signed in. */
export default function SecureAccount() {
  const signedIn = useSessionStore((s) => s.status === 'signedIn');
  return <Redirect href={signedIn ? '/settings/change-password' : '/forgot-password'} />;
}
