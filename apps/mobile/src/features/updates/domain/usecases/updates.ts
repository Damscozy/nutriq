import type { UpdateRepository } from '../repositories/UpdateRepository';

export type UpdateCheck = 'ready' | 'current' | 'unsupported' | 'failed';

export const CHECK_TEXT: Record<UpdateCheck, string> = {
  ready: 'A new version is ready.',
  current: 'You have the latest version.',
  unsupported: 'This build can’t update itself. Install the newest app instead.',
  failed: 'We couldn’t check for updates. Try again when you’re online.',
};

export function createUpdateUseCases(repo: UpdateRepository) {
  return {
    /** Looks for a new version of the app's code and downloads it. It is used after the next restart. */
    async check(): Promise<UpdateCheck> {
      if (!repo.supported()) return 'unsupported';
      try {
        return (await repo.available()) && (await repo.download()) ? 'ready' : 'current';
      } catch {
        return 'failed';
      }
    },
    restart: () => repo.restart(),
  };
}
