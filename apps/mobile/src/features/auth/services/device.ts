import * as Device from 'expo-device';

/** For the sign-in alert email, e.g. "Pixel 9, Android 16". */
export function deviceName(): string | undefined {
  return Device.modelName ? `${Device.modelName}, ${Device.osName ?? ''} ${Device.osVersion ?? ''}`.trim() : undefined;
}
