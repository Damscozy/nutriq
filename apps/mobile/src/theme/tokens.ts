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
  // Aubergine ink on a cool paper grey, palm-leaf green for actions. Colour comes from `fields` and the stickers.
  primary: '#076336',
  onPrimary: '#FFFFFF',
  secondary: '#DDF3D3',
  onSecondary: '#08522F',
  accent: '#FFC933',
  background: '#FAF9FC',
  surface: '#FFFFFF',
  surfaceMuted: '#EAE7F0',
  text: '#2A1533',
  textSecondary: '#5D4B68',
  border: '#D9D3E0',
  warning: '#9A5200',
  warningSurface: '#FFEFC2',
  error: '#A3200F',
  errorSurface: '#FFE1DA',
  success: '#16894F',
  overlay: 'rgba(42, 21, 51, 0.5)',
  protein: '#E8512F',
  carbs: '#F0B000',
  fat: '#8F6BEB',
  water: '#2C9BE0',
  track: '#E4E0EA',
};

export const darkColors: ColorTokens = {
  // The same market after dark: aubergine surfaces, a brighter leaf green for actions.
  primary: '#7BDC8F',
  onPrimary: '#1C1023',
  secondary: '#244A34',
  onSecondary: '#C8F5CF',
  accent: '#FFC933',
  background: '#1C1023',
  surface: '#2B1B34',
  surfaceMuted: '#3A2845',
  text: '#F8F3FB',
  textSecondary: '#C3B3CD',
  border: '#4B3757',
  warning: '#FFC25C',
  warningSurface: '#4A3512',
  error: '#FFA08F',
  errorSurface: '#4D231F',
  success: '#7BDC8F',
  overlay: 'rgba(0, 0, 0, 0.6)',
  protein: '#FF7D5E',
  carbs: '#FFC933',
  fat: '#B79CFF',
  water: '#6CC4FF',
  track: '#47344F',
};

/**
 * Flat colour for whole first-run pages, and for a few strong cards and tiles inside the app, where the page itself
 * stays near white. Each area owns one: Home yolk, My Plan leaf, Assistant lilac, Progress sky, Profile peach. Text,
 * actions and errors meet WCAG AA on every field.
 */
export const fields = {
  light: { yolk: '#FFC933', leaf: '#BDE8B0', lilac: '#D9C8FF', sky: '#BFE3FF', peach: '#FFC7B3' },
  dark: { yolk: '#663C0E', leaf: '#1F4A33', lilac: '#443067', sky: '#1C4260', peach: '#61302A' },
} as const;

export type FieldName = keyof (typeof fields)['light'];

const FIELD_ORDER: FieldName[] = ['leaf', 'yolk', 'sky', 'peach', 'lilac'];

/** A steady colour for something without its own (a food, a category): the same key always gets the same field. */
export function fieldFor(key: string): FieldName {
  let n = 0;
  for (const ch of key) n = (n * 31 + ch.charCodeAt(0)) % 9973;
  return FIELD_ORDER[n % FIELD_ORDER.length]!;
}

/** Paint for the illustrations. The same in light and dark, as a printed sticker would be. */
export const stickerColors = {
  white: '#FFFFFF',
  cream: '#FFF1D0',
  ink: '#2A1533',
  tomato: '#EE4B2B',
  coral: '#FF8A6B',
  blush: '#FF9C85',
  orange: '#F98A1D',
  yolk: '#FFB800',
  tomatoDeep: '#CC3420',
  leaf: '#1F9D55',
  lime: '#B6E04B',
  sky: '#5DB9F5',
  lilac: '#A98BF5',
  tan: '#E0A766',
  brown: '#8A4B2A',
  mist: '#D5CDE0',
} as const;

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
  xl: 28,
  xxl: 40,
  pill: 999,
} as const;

export const fontFamilies = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  display: 'BricolageGrotesque_800ExtraBold',
  heading: 'BricolageGrotesque_700Bold',
} as const;

export const typography = {
  display: { fontFamily: fontFamilies.display, fontSize: 42, lineHeight: 44, letterSpacing: -1.2 },
  h1: { fontFamily: fontFamilies.display, fontSize: 30, lineHeight: 34, letterSpacing: -0.7 },
  h2: { fontFamily: fontFamilies.heading, fontSize: 20, lineHeight: 26, letterSpacing: -0.2 },
  body: { fontFamily: fontFamilies.regular, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: fontFamilies.semibold, fontSize: 16, lineHeight: 24 },
  caption: { fontFamily: fontFamilies.regular, fontSize: 13, lineHeight: 18 },
  label: { fontFamily: fontFamilies.medium, fontSize: 14, lineHeight: 20 },
  /** The one big number on a screen. */
  hero: { fontFamily: fontFamilies.display, fontSize: 68, lineHeight: 70, letterSpacing: -2.5 },
  stat: { fontFamily: fontFamilies.display, fontSize: 32, lineHeight: 38, letterSpacing: -0.6 },
} as const;

export type TypographyVariant = keyof typeof typography;

export const shadows = {
  none: {},
  // Drawn only outside the card. Android's own shadow also sits behind it and shows through while the card fades.
  sm: { boxShadow: '0px 6px 36px rgba(42, 21, 51, 0.07)' },
  md: {
    shadowColor: '#2A1533',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  lg: {
    shadowColor: '#2A1533',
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
  buttonHeight: 56,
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
  return lum > 0.3 ? stickerColors.ink : '#FFFFFF';
}

export interface Theme {
  scheme: 'light' | 'dark';
  colors: ColorTokens;
  fields: Record<FieldName, string>;
  spacing: typeof spacing;
  radii: typeof radii;
  typography: typeof typography;
  shadows: typeof shadows;
  elevation: typeof elevation;
  sizes: typeof sizes;
}

const shared = { spacing, radii, typography, shadows, elevation, sizes };

export const lightTheme: Theme = { scheme: 'light', colors: lightColors, fields: fields.light, ...shared };
export const darkTheme: Theme = { scheme: 'dark', colors: darkColors, fields: fields.dark, ...shared };
