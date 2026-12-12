/**
 * NutriQ design tokens. Components must read colours from the theme (useTheme) — never hard-code.
 */

export interface ColorTokens {
  primary: string;
  onPrimary: string;
  secondary: string;
  onSecondary: string;
  accent: string;
  background: string;
  surface: string;
  surfaceMuted: string;
  text: string;
  textSecondary: string;
  border: string;
  warning: string;
  warningSurface: string;
  error: string;
  errorSurface: string;
  success: string;
  overlay: string;
  /** Macro colours used by charts */
  protein: string;
  carbs: string;
  fat: string;
  water: string;
  track: string;
}

export const lightColors: ColorTokens = {
  // Light companion to the dark green brand look: mint background, deep green buttons with lime text.
  primary: '#143A33',
  onPrimary: '#D7F37A',
  secondary: '#E6F7B8',
  onSecondary: '#143A33',
  accent: '#D7F37A',
  background: '#EEF5E8',
  surface: '#FFFFFF',
  surfaceMuted: '#E3EEDC',
  text: '#0F231F',
  textSecondary: '#55685F',
  border: '#D6E3CF',
  warning: '#C77700',
  warningSurface: '#FCEFD6',
  error: '#C9443C',
  errorSurface: '#FBE5E3',
  success: '#2F8F4E',
  overlay: 'rgba(8, 24, 20, 0.45)',
  protein: '#1E9BD0',
  carbs: '#7FA31C',
  fat: '#E08A00',
  water: '#1E9BD0',
  track: '#E0EAD9',
};

export const darkColors: ColorTokens = {
  // The brand look: deep green background, translucent-feeling green cards, lime for actions and selections.
  primary: '#D7F37A',
  onPrimary: '#10231F',
  secondary: '#24443D',
  onSecondary: '#D7F37A',
  accent: '#D7F37A',
  background: '#0D2622',
  surface: '#173430',
  surfaceMuted: '#1F3F39',
  text: '#F1F6EE',
  textSecondary: '#A6BAB3',
  border: '#2A4A44',
  warning: '#F5A524',
  warningSurface: '#3A3320',
  error: '#FF8A7E',
  errorSurface: '#3A2422',
  success: '#9BE07A',
  overlay: 'rgba(0, 0, 0, 0.6)',
  protein: '#4CC3F0',
  carbs: '#D7F37A',
  fat: '#F5A524',
  water: '#4CC3F0',
  track: '#2A4A44',
};

export const spacing = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
} as const;

export const fontFamilies = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const typography = {
  display: { fontFamily: fontFamilies.bold, fontSize: 32, lineHeight: 40, letterSpacing: -0.5 },
  h1: { fontFamily: fontFamilies.semibold, fontSize: 24, lineHeight: 32, letterSpacing: -0.3 },
  h2: { fontFamily: fontFamilies.semibold, fontSize: 18, lineHeight: 26 },
  body: { fontFamily: fontFamilies.regular, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: fontFamilies.semibold, fontSize: 16, lineHeight: 24 },
  caption: { fontFamily: fontFamilies.regular, fontSize: 13, lineHeight: 18 },
  label: { fontFamily: fontFamilies.medium, fontSize: 14, lineHeight: 20 },
  stat: { fontFamily: fontFamilies.bold, fontSize: 28, lineHeight: 34, letterSpacing: -0.4 },
} as const;

export type TypographyVariant = keyof typeof typography;

export const shadows = {
  none: {},
  sm: {
    shadowColor: '#0B1A14',
    shadowOpacity: 0.05,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  md: {
    shadowColor: '#0B1A14',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  lg: {
    shadowColor: '#0B1A14',
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
} as const;

/**
 * Elevation by role, so components ask for "card" or "sheet" rather than a raw shadow. Dark mode relies more on
 * surface colour than on shadow, which is barely visible on dark backgrounds.
 */
export const elevation = {
  flat: shadows.none,
  card: shadows.sm,
  raised: shadows.md,
  sheet: shadows.lg,
} as const;

/** Component dimensions in points. */
export const sizes = {
  minTouch: 44,
  buttonHeight: 52,
  buttonHeightCompact: 40,
  inputHeight: 52,
  chipHeight: 36,
  iconSm: 16,
  iconMd: 20,
  iconLg: 24,
  avatar: 40,
  tabBarIcon: 24,
  progressBar: 8,
  /** Content is centred and capped at this width on tablets and the web. */
  maxContentWidth: 640,
} as const;

/** Window-width breakpoints (points). */
export const breakpoints = {
  compact: 0,
  medium: 600,
  expanded: 840,
} as const;

/** Minimum touch target in points (WCAG / platform HIG). */
export const MIN_TOUCH = sizes.minTouch;

/** Dark or light text, whichever reads better on a solid #RRGGBB background (used for coloured tiles). */
export function readableOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.3 ? '#10231F' : '#FFFFFF';
}

export interface Theme {
  scheme: 'light' | 'dark';
  colors: ColorTokens;
  spacing: typeof spacing;
  radii: typeof radii;
  typography: typeof typography;
  shadows: typeof shadows;
  elevation: typeof elevation;
  sizes: typeof sizes;
}

/**
 * Onboarding uses its own light palette (teal header glow, white option cards, orange progress), whatever the app
 * theme is, so the first-run flow looks the same for everyone.
 */
/** Onboarding always uses the dark green brand look, whatever the app theme is. */
export const onboardingColors: ColorTokens = { ...darkColors };

/** Decorative colours for the onboarding header and progress bar. */
export const onboardingDecor = {
  headerTop: '#0D2622',
  headerMid: '#3E6B45',
  orbLight: '#F2FFC4',
  orbMid: '#B7DA5C',
  orbDark: '#3E6B45',
  progress: '#F5A524',
  onProgress: '#10231F',
} as const;

/** Soft header wash for in-app screens: a light teal tint that keeps dark text readable. */
export const headerWash = {
  light: { top: '#C9E7A6', mid: '#E2F0D6' },
  dark: { top: '#4B7A47', mid: '#15332D' },
} as const;

export const lightTheme: Theme = { scheme: 'light', colors: lightColors, spacing, radii, typography, shadows, elevation, sizes };
export const darkTheme: Theme = { scheme: 'dark', colors: darkColors, spacing, radii, typography, shadows, elevation, sizes };
export const onboardingTheme: Theme = { scheme: 'dark', colors: onboardingColors, spacing, radii, typography, shadows, elevation, sizes };
