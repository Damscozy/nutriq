import * as ScreenCapture from 'expo-screen-capture';
import { Platform } from 'react-native';

/** Hides the app in the recent apps list. Android can only do that by blocking screenshots of the app as well. */
export async function hideFromAppSwitcher(on: boolean): Promise<void> {
  try {
    if (Platform.OS === 'android') await (on ? ScreenCapture.preventScreenCaptureAsync() : ScreenCapture.allowScreenCaptureAsync());
    if (Platform.OS === 'ios') await (on ? ScreenCapture.enableAppSwitcherProtectionAsync(1) : ScreenCapture.disableAppSwitcherProtectionAsync());
  } catch {
    // The lock itself still works.
  }
}
