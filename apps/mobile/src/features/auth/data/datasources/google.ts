/**
 * Google sign-in boundary. The native SDK returns a Google ID token; the app sends it to POST /auth/google and the
 * backend verifies issuer, audience, signature and expiry before trusting any claim. Nothing here decides who the
 * user is.
 *
 * Configuration (see docs/development-setup.md):
 *   EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID  OAuth "Web application" client ID; the ID token's audience. Required.
 *   EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID  iOS OAuth client ID (iOS builds).
 *   GOOGLE_IOS_URL_SCHEME             reversed iOS client ID, read by app.config.ts for the native config plugin.
 * The backend must list the same client IDs in GOOGLE_CLIENT_IDS. The SDK is native code, so it needs a development
 * or store build; it is not available in Expo Go or on the web.
 */
import { Platform } from 'react-native';

export type GoogleResult = { type: 'success'; idToken: string } | { type: 'cancelled' } | { type: 'unavailable'; reason: string };

export const googleClientConfig = {
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || null,
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || null,
};

type GoogleModule = typeof import('@react-native-google-signin/google-signin');

let mod: GoogleModule | null | undefined;
let configured = false;

/** Loads the native module lazily so the web build and Expo Go keep working without it. */
function load(): GoogleModule | null {
  if (mod !== undefined) return mod;
  if (Platform.OS === 'web') return (mod = null);
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require('@react-native-google-signin/google-signin') as GoogleModule;
  } catch {
    mod = null;
  }
  return mod;
}

/** Why Google sign-in cannot run in this build, or null when the app side is ready. */
export function googleUnavailableReason(): string | null {
  if (Platform.OS === 'web') return 'Google sign-in is available in the mobile app.';
  if (!googleClientConfig.webClientId) return 'Google sign-in is not set up in this build of the app.';
  if (!load()) return 'Google sign-in needs a development or store build of the app.';
  return null;
}

export async function signInWithGoogle(): Promise<GoogleResult> {
  const reason = googleUnavailableReason();
  const g = load();
  if (reason || !g) return { type: 'unavailable', reason: reason ?? 'Google sign-in is unavailable.' };
  const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } = g;
  if (!configured) {
    GoogleSignin.configure({ webClientId: googleClientConfig.webClientId!, iosClientId: googleClientConfig.iosClientId ?? undefined });
    configured = true;
  }
  try {
    if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // Always show the account picker so a different Google account can be chosen.
    await GoogleSignin.signOut().catch(() => undefined);
    const res = await GoogleSignin.signIn();
    if (!isSuccessResponse(res)) return { type: 'cancelled' };
    if (!res.data.idToken) return { type: 'unavailable', reason: 'Google did not return an ID token. Check the web client ID.' };
    return { type: 'success', idToken: res.data.idToken };
  } catch (e) {
    if (isErrorWithCode(e)) {
      if (e.code === statusCodes.SIGN_IN_CANCELLED || e.code === statusCodes.IN_PROGRESS) return { type: 'cancelled' };
      if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) return { type: 'unavailable', reason: 'Google Play services are not available on this device.' };
    }
    return { type: 'unavailable', reason: 'Google sign-in failed. Please try again.' };
  }
}

/** Signs out of the Google SDK too, so the next Google sign-in shows the account picker. */
export async function signOutOfGoogle(): Promise<void> {
  const g = mod ?? null;
  if (g && configured) await g.GoogleSignin.signOut().catch(() => undefined);
}
