import { getAppIconName, setAlternateAppIcon, supportsAlternateIcons } from 'expo-alternate-app-icons';

import type { AppIconRepository } from '../../domain/repositories/AppIconRepository';

export const appIconRepository: AppIconRepository = {
  supported: supportsAlternateIcons,
  current: () => (supportsAlternateIcons ? getAppIconName() : null),
  set: async (icon) => {
    await setAlternateAppIcon(icon);
  },
};
