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
  primary: '#176B53',
  onPrimary: '#FFFFFF',
  secondary: '#DFF3E9',
  onSecondary: '#176B53',
  accent: '#B9D98B',
  background: '#F8FAF7',
  surface: '#FFFFFF',
  surfaceMuted: '#F1F5F2',
  text: '#18251F',
  textSecondary: '#77847C',
  border: '#E7ECE8',
  warning: '#E7A23B',
  warningSurface: '#FBF0DD',
  error: '#D9534F',
  errorSurface: '#FBE7E6',
  success: '#176B53',
  overlay: 'rgba(16, 26, 22, 0.45)',
  protein: '#176B53',
  carbs: '#B9D98B',
  fat: '#E7A23B',
  water: '#4C9DBF',
  track: '#E7ECE8',
};

export const darkColors: ColorTokens = {
  primary: '#4BB58B',
  onPrimary: '#0B1A14',
  secondary: '#1F3A2F',
  onSecondary: '#DFF3E9',
  accent: '#B9D98B',
  background: '#101A16',
  surface: '#19251F',
  surfaceMuted: '#213029',
  text: '#F3F7F3',
  textSecondary: '#A0ADA5',
  border: '#2A3931',
  warning: '#E7A23B',
  warningSurface: '#3A2E1A',
  error: '#E06A66',
  errorSurface: '#3A1F1E',
  success: '#4BB58B',
  overlay: 'rgba(0, 0, 0, 0.6)',
  protein: '#4BB58B',
  carbs: '#B9D98B',
  fat: '#E7A23B',
  water: '#6DB7D6',
  track: '#2A3931',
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
export const onboardingColors: ColorTokens = {
  ...lightColors,
  primary: '#245A52',
  onPrimary: '#FFFFFF',
  secondary: '#EAF3FB',
  onSecondary: '#245A52',
  accent: '#F29D0B',
  background: '#F6F7F8',
  surface: '#FFFFFF',
  surfaceMuted: '#EEF1F2',
  text: '#121A18',
  textSecondary: '#5F6B68',
  border: '#E3E8E7',
  track: '#ECEFEF',
};

/** Decorative colours for the onboarding header and progress bar. */
export const onboardingDecor = {
  headerTop: '#2B5F57',
  headerMid: '#5E8C88',
  orbLight: '#D7ECF7',
  orbMid: '#7FB4D3',
  orbDark: '#2F6F95',
  progress: '#F29D0B',
  onProgress: '#FFFFFF',
} as const;

export const lightTheme: Theme = { scheme: 'light', colors: lightColors, spacing, radii, typography, shadows, elevation, sizes };
export const darkTheme: Theme = { scheme: 'dark', colors: darkColors, spacing, radii, typography, shadows, elevation, sizes };
export const onboardingTheme: Theme = { scheme: 'light', colors: onboardingColors, spacing, radii, typography, shadows, elevation, sizes };
