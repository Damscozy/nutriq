import { breakpoints, sizes } from '@/theme/tokens';

export type SizeClass = 'compact' | 'medium' | 'expanded';

/** Phone portrait is `compact`; small tablets and phone landscape `medium`; large tablets and the web `expanded`. */
export function sizeClass(width: number): SizeClass {
  if (width >= breakpoints.expanded) return 'expanded';
  if (width >= breakpoints.medium) return 'medium';
  return 'compact';
}

/** Number of grid columns for cards at a given width. */
export function columnsFor(width: number): 1 | 2 | 3 {
  const c = sizeClass(width);
  return c === 'expanded' ? 3 : c === 'medium' ? 2 : 1;
}

/** Usable content width: the window width minus horizontal padding, capped at `sizes.maxContentWidth`. */
export function contentWidth(width: number, horizontalPadding: number): number {
  return Math.max(0, Math.min(width, sizes.maxContentWidth) - horizontalPadding * 2);
}
