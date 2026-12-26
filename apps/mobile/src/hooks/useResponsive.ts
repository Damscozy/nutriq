import { useWindowDimensions } from 'react-native';

import { useTheme } from '@/theme';
import { columnsFor, contentWidth, isTight, sizeClass, type SizeClass } from '@/utils/responsive';

export interface Responsive {
  width: number;
  height: number;
  /** The system text size setting, 1 being the default. */
  fontScale: number;
  sizeClass: SizeClass;
  isCompact: boolean;
  /** Small phone or enlarged text: stack side-by-side content. */
  tight: boolean;
  columns: 1 | 2 | 3;
  /** Width available to screen content inside the standard horizontal padding. */
  contentWidth: number;
}

/** Layout information that updates on rotation, split-screen and window resizing. */
export function useResponsive(): Responsive {
  const { width, height, fontScale } = useWindowDimensions();
  const { spacing } = useTheme();
  const cls = sizeClass(width);
  return { width, height, fontScale, sizeClass: cls, isCompact: cls === 'compact', tight: isTight(width, fontScale), columns: columnsFor(width), contentWidth: contentWidth(width, spacing.xl) };
}
