import Constants from 'expo-constants';

/**
 * Runtime configuration. `EXPO_PUBLIC_API_URL` is inlined by Metro at build time; `app.config.ts` also forwards it
 * through `extra.apiUrl` so EAS builds pick it up. There is intentionally no hard-coded production fallback.
 */
function readApiUrl(): string | null {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  const fromExtra = (Constants.expoConfig?.extra as { apiUrl?: string | null } | undefined)?.apiUrl;
  const url = fromEnv || fromExtra || null;
  return url ? url.replace(/\/+$/, '') : null;
}

export const env = {
  apiUrl: readApiUrl(),
  isDev: typeof __DEV__ !== 'undefined' ? __DEV__ : false,
} as const;

export const API_TIMEOUT_MS = 15_000;
export const API_LONG_TIMEOUT_MS = 120_000;
