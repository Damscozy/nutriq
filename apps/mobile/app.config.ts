import fs from 'fs';
import path from 'path';

import type { ConfigContext, ExpoConfig } from 'expo/config';

import seasons from './src/features/seasons/domain/seasons.json';

// Google sign-in's native config plugin needs the reversed iOS client ID. It is only added when configured, so builds
// without Google credentials still work (the button then explains that Google sign-in is not set up).
const googleIosUrlScheme = process.env.GOOGLE_IOS_URL_SCHEME;

/** The Expo project for builds, updates and push tokens. Public, not a secret. */
const EAS_PROJECT_ID = '4f0e3a93-c8bb-46e1-9fba-41f0b3d04549';

/** `dev` is a second app that installs beside the real one on Android (plugins/withFlavors.js). */
const isDev = process.env.APP_FLAVOR === 'dev';

/**
 * Firebase delivers push notifications on Android (docs/messages.md). Without its file, or when the file does not list
 * this app, the build still works and the app just gets no messages. The file is public, not a secret.
 */
const FIREBASE_FILE = './google-services.json';
const ANDROID_PACKAGE = 'com.nutriq.app';
function firebaseFile(): string | undefined {
  const file = path.join(__dirname, FIREBASE_FILE);
  if (!fs.existsSync(file)) return undefined;
  const { client } = JSON.parse(fs.readFileSync(file, 'utf8')) as { client: { client_info: { android_client_info: { package_name: string } } }[] };
  const app = isDev ? `${ANDROID_PACKAGE}.dev` : ANDROID_PACKAGE;
  if (client.some((c) => c.client_info.android_client_info.package_name === app)) return FIREBASE_FILE;
  console.warn(`google-services.json has no app ${app}: this build gets no push notifications.`);
  return undefined;
}

/** Shown by iOS the first time Face ID is used. Both plugins write the same Info.plist key. */
const FACE_ID_REASON = 'NutriQ uses Face ID to sign you in and to unlock the app.';

/**
 * Dynamic Expo config. The API base URL is injected from `EXPO_PUBLIC_API_URL` (see `.env.example`);
 * no production URL is hard-coded. EAS profiles set it per environment in `eas.json`.
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: isDev ? 'NutriQ (Dev)' : 'NutriQ',
  slug: 'nutriq',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: isDev ? 'nutriq-dev' : 'nutriq',
  // The fingerprint keeps an update away from builds it does not fit (fingerprint.config.js).
  updates: {
    url: `https://u.expo.dev/${EAS_PROJECT_ID}`,
    // An app built on a computer has no channel of its own. EAS builds replace this with the one in eas.json.
    requestHeaders: { 'expo-channel-name': isDev ? 'development' : 'production' },
  },
  runtimeVersion: { policy: 'fingerprint' },
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: 'com.nutriq.app',
    supportsTablet: false,
    infoPlist: {
      UIBackgroundModes: ['remote-notification'],
    },
  },
  android: {
    package: ANDROID_PACKAGE,
    googleServicesFile: firebaseFile(),
    adaptiveIcon: {
      backgroundColor: '#FFC933',
      foregroundImage: './assets/images/android-icon-foreground.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    permissions: ['POST_NOTIFICATIONS', 'SCHEDULE_EXACT_ALARM'],
    // The template and packages ask for these and the app never uses them: drawing over other apps, and shared storage.
    blockedPermissions: [
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      // expo-screen-capture asks for photos to notice screenshots, which NutriQ doesn't do.
      'android.permission.READ_MEDIA_IMAGES',
    ],
    // Meals, weight and allergies are cached on the phone. Keep them out of cloud backups; the server has them anyway.
    allowBackup: false,
  },
  web: {
    output: 'static',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#FAF9FC',
        image: './assets/images/splash-icon.png',
        imageWidth: 96,
        dark: { backgroundColor: '#1C1023', image: './assets/images/splash-icon.png' },
      },
    ],
    // Icons must be inside the app when it is built; the server only picks which season is on (docs/seasons.md).
    [
      'expo-alternate-app-icons',
      seasons.map((s) => ({
        name: s.icon,
        ios: `./assets/images/seasons/${s.id}.png`,
        android: { foregroundImage: `./assets/images/seasons/${s.id}-foreground.png`, backgroundColor: s.color },
      })),
    ],
    ['expo-secure-store', { faceIDPermission: FACE_ID_REASON }],
    ['expo-local-authentication', { faceIDPermission: FACE_ID_REASON }],
    'expo-localization',
    'expo-sharing',
    'expo-font',
    [
      'expo-notifications',
      {
        // Android draws only the outline of this image, so it must be the one-colour icon.
        icon: './assets/images/android-icon-monochrome.png',
        color: '#076336',
      },
    ],
    './plugins/withFlavors',
    './plugins/withReleaseHardening',
    './plugins/withWidgetRefresh',
    [
      'expo-widgets',
      {
        enableAndroid: true,
        widgets: [
          {
            name: 'MealWidget',
            displayName: 'Next meal',
            description: 'Your next meal and the calories you have left today.',
            // No `initialLayout`: it breaks the build (expo/expo#54914), so the widget is blank until the app is first opened.
            ios: { supportedFamilies: ['systemSmall', 'systemMedium'] },
            android: { minWidth: 180, minHeight: 150, targetCellWidth: 3, targetCellHeight: 2 },
          },
        ],
      },
    ],
    ...(googleIosUrlScheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme: googleIosUrlScheme }] as [string, unknown]] : []),
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? null,
    eas: {
      projectId: EAS_PROJECT_ID,
    },
  },
});
