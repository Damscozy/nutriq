import * as Updates from 'expo-updates';

import type { UpdateRepository } from '../../domain/repositories/UpdateRepository';

export const updateRepository: UpdateRepository = {
  supported: () => !__DEV__ && Updates.isEnabled,
  available: async () => (await Updates.checkForUpdateAsync()).isAvailable,
  download: async () => {
    const got = await Updates.fetchUpdateAsync();
    return got.isNew || got.isRollBackToEmbedded;
  },
  restart: () => Updates.reloadAsync(),
};
