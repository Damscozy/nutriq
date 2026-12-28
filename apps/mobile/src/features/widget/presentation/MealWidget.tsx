import type { WidgetEntry } from '../domain/usecases/entries';
import type { WidgetLook } from './look';

/**
 * Widgets exist on iOS and Android only (see the platform files). Keep this file `.tsx` like them: Metro tries every
 * `.ts` name before any `.tsx`, so a `.ts` here would win on phones too and leave the widget blank.
 */
export function updateMealWidget(_entries: WidgetEntry[], _look: WidgetLook): Promise<void> {
  return Promise.resolve();
}
