import type { Season } from '@/features/seasons/domain/seasons';
import { readableOn } from '@/theme/tokens';

/** Colours and mascot, the same for every entry. */
export type WidgetLook = { color: string; colorDark: string; ink: string; inkDark: string; rodo: string };

/** Home's yolk field and ink, light and dark. */
export const EVERYDAY_LOOK: WidgetLook = { color: '#FFC933', colorDark: '#663C0E', ink: '#2A1533', inkDark: '#F8F3FB', rodo: 'rodo' };

export function widgetLook(season: Season | null): WidgetLook {
  if (!season) return EVERYDAY_LOOK;
  const ink = readableOn(season.color);
  return { color: season.color, colorDark: season.color, ink, inkDark: ink, rodo: season.id };
}
