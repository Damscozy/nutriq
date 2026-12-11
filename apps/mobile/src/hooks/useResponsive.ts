import { useWindowDimensions } from 'react-native';

import { useTheme } from '@/theme';
import { columnsFor, contentWidth, sizeClass, type SizeClass } from '@/utils/responsive';

export interface Responsive {
  width: number;
  height: number;
  sizeClass: SizeClass;
  isCompact: boolean;
  columns: 1 | 2 | 3;
  /** Width available to screen content inside the standard horizontal padding. */
  contentWidth: number;
}

/** Layout information that updates on rotation, split-screen and window resizing. */
export function useResponsive(): Responsive {
  const { width, height } = useWindowDimensions();
  const { spacing } = useTheme();
  const cls = sizeClass(width);
  return { width, height, sizeClass: cls, isCompact: cls === 'compact', columns: columnsFor(width), contentWidth: contentWidth(width, spacing.xl) };
}
