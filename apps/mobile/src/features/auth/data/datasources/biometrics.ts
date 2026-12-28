import * as LocalAuthentication from 'expo-local-authentication';
import { Platform } from 'react-native';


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
