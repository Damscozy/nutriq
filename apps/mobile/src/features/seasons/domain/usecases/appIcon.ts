import type { AppIconRepository } from '../repositories/AppIconRepository';
import { currentSeason } from '../seasons';

type Flags = Record<string, boolean> | undefined;

export function createAppIconUseCases(repo: AppIconRepository) {
  return {
    supported: repo.supported,
    current: () => repo.current(),
    change: (icon: string | null) => repo.set(icon),
  };
}

/** The festive icon outlived its season. Without an answer from the server the season may still be on. */
export const seasonOver = (flags: Flags, icon: string | null): boolean => !!flags && !!icon && icon !== currentSeason(flags)?.icon;
