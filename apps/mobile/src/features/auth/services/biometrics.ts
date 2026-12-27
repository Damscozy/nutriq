import * as LocalAuthentication from 'expo-local-authentication';
import { Platform } from 'react-native';

import { confirm } from '@/components/ui/ConfirmSheet';
import { usePreferencesStore } from '@/stores/preferences-store';
import type { User } from '@/types/api';

/** What this phone calls its biometrics, or null when none is set up. */
export async function biometricLabel(): Promise<string | null> {
  try {
    if (!(await LocalAuthentication.hasHardwareAsync()) || !(await LocalAuthentication.isEnrolledAsync())) return null;
    // Android can offer face and fingerprint together, and the phone picks one.
    if (Platform.OS !== 'ios') return 'fingerprint or face';
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
    return types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION) ? 'Face ID' : 'Touch ID';
  } catch {
    return null;
  }
}

let asking = false;
/** True while the system prompt is open. Its passcode page can send the app to the background, which is not leaving it. */
export const isAskingForBiometrics = () => asking;

/** Asks for the user's face, fingerprint or phone passcode. Resolves false when they cancel or fail. */
export async function confirmBiometrics(reason: string): Promise<boolean> {
  if (asking) return false;
  asking = true;
  try {
    return (await LocalAuthentication.authenticateAsync({ promptMessage: reason, cancelLabel: 'Cancel' })).success;
  } catch {
    return false;
  } finally {
    asking = false;
  }
}

/** Turns biometric sign-in on for this user after checking that it works for them. */
export async function enableBiometricSignIn(user: User): Promise<boolean> {
  if (!(await confirmBiometrics('Turn on quick sign-in for NutriQ'))) return false;
  usePreferencesStore.getState().setSecurity({ biometricUserId: user.id });
  return true;
}

/** Offers biometric sign-in once, after a normal sign-in. */
export async function offerBiometricSignIn(user: User): Promise<void> {
  const prefs = usePreferencesStore.getState();
  if (prefs.biometricUserId === user.id || prefs.biometricOfferedTo === user.id) return;
  const label = await biometricLabel();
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
