import { publicSdkKey, testStoreKey } from '../data/datasources/revenueCatService';

const dev = global as unknown as { __DEV__: boolean };
const KEYS = ['EXPO_PUBLIC_REVENUECAT_IOS_KEY', 'EXPO_PUBLIC_REVENUECAT_ANDROID_KEY', 'EXPO_PUBLIC_REVENUECAT_TEST_KEY', 'EXPO_PUBLIC_APP_ENV'];

/** `compiledForDev` is Metro or a debug build; `appEnv` is what the Makefile sets for each APK. */
function build(compiledForDev: boolean, appEnv?: string) {
  dev.__DEV__ = compiledForDev;
  process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY = 'ios-key';
  process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY = 'android-key';
  process.env.EXPO_PUBLIC_REVENUECAT_TEST_KEY = 'practice-key';
  if (appEnv) process.env.EXPO_PUBLIC_APP_ENV = appEnv;
  else delete process.env.EXPO_PUBLIC_APP_ENV;
}

afterEach(() => {
  dev.__DEV__ = true;
  KEYS.forEach((k) => delete process.env[k]);
});

describe('RevenueCat keys', () => {
  it('uses the Test Store in development builds', () => {
    build(true);
    expect(publicSdkKey('ios')).toBe('practice-key');
    build(false, 'development');
    expect(publicSdkKey('android')).toBe('practice-key');
  });

  it('never uses the Test Store in a store build, even when its key is present', () => {
    for (const appEnv of ['production', 'preview', undefined]) {
      build(false, appEnv);
      expect(testStoreKey()).toBeNull();
      expect(publicSdkKey('ios')).toBe('ios-key');
      expect(publicSdkKey('android')).toBe('android-key');
    }
  });

  it('uses the real store keys in development when there is no Test Store key', () => {
    build(true);
    delete process.env.EXPO_PUBLIC_REVENUECAT_TEST_KEY;
    expect(publicSdkKey('android')).toBe('android-key');
  });
});
