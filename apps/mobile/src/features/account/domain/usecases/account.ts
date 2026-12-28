import type { AccountRepository } from '../repositories/AccountRepository';

const CONFIRM_WORD = 'DELETE';

/** Password accounts confirm with their password. Google-only accounts have none, so they type DELETE. */
export const canDelete = (typed: string, hasPassword: boolean): boolean => (hasPassword ? typed.length > 0 : typed.trim() === CONFIRM_WORD);

/** `endSession` signs out on this phone. The server has already ended the session itself. */
export function createAccountUseCases(repo: AccountRepository) {
  return {
    exportData: () => repo.exportData(),
    /** Signing in again brings a paused account back. */
    async pause(endSession: () => Promise<void>): Promise<void> {
      await repo.pause();
      await endSession();
    },
    /** Permanent. */
    async delete(typed: string, hasPassword: boolean, endSession: () => Promise<void>): Promise<void> {
      await repo.delete(hasPassword ? { password: typed } : { confirm: typed.trim() });
      await endSession();
    },
  };
}
