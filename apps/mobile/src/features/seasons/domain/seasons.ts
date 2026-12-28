/**
 * Festive looks for the app icon and the home widget. The server decides when a season is on, with the feature flag
 * `season.<id>` (see docs/seasons.md). If several are on, the first in seasons.json wins.
 */
import seasons from './seasons.json';

/** `icon` is the name of the icon built into the app (see app.config.ts). */
export type Season = (typeof seasons)[number];

export const SEASONS: Season[] = seasons;

export function currentSeason(flags: Record<string, boolean> | undefined): Season | null {
  return SEASONS.find((s) => flags?.[`season.${s.id}`]) ?? null;
}
