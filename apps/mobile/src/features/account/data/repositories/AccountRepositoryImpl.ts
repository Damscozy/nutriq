import { accountApi } from '@/services/api/endpoints';

import type { AccountRepository } from '../../domain/repositories/AccountRepository';
import { shareExport } from '../datasources/exportFile';

export const accountRepository: AccountRepository = {
  exportData: async () => shareExport(await accountApi.exportData()),
  pause: async () => {
    await accountApi.pause();
  },
  delete: async (proof) => {
    await accountApi.deleteAccount(proof);
  },
};
