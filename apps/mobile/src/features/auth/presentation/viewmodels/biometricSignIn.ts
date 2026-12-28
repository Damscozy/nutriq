import { confirm } from '@/components/ui/ConfirmSheet';
import { usePreferencesStore } from '@/stores/preferences-store';
import type { User } from '@/types/api';

import { biometrics } from '../../di';

/** Turns biometric sign-in on for this user after checking that it works for them. */
export async function enableBiometricSignIn(user: User): Promise<void> {
  if (await biometrics.confirm('Turn on quick sign-in for NutriQ')) usePreferencesStore.getState().setSecurity({ biometricUserId: user.id });
}

/** Offers biometric sign-in once, after a normal sign-in. */
export async function offerBiometricSignIn(user: User): Promise<void> {
  const prefs = usePreferencesStore.getState();
  if (prefs.biometricUserId === user.id || prefs.biometricOfferedTo === user.id) return;
  const label = await biometrics.label();
  if (!label) return;
  prefs.setSecurity({ biometricOfferedTo: user.id });
  // Let the next page finish arriving: a dialog that opens mid-change leaves a blank page behind it on Android.
  await new Promise((r) => setTimeout(r, 700));
  confirm({
    title: `Use ${label} next time?`,
    message: 'Sign in to NutriQ without typing your password. You can change this in Profile.',
    action: 'Turn on',
    cancel: 'Not now',
    onConfirm: () => void enableBiometricSignIn(user),
  });
}
