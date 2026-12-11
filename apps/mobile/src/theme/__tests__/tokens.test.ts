import { darkColors, darkTheme, lightColors, lightTheme, type ColorTokens } from '../tokens';

/** WCAG relative luminance contrast ratio between two #RRGGBB colours. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('design tokens', () => {
  it('uses the brand palette exactly', () => {
    expect(lightColors).toMatchObject({
      primary: '#245A52', secondary: '#EAF3FB', accent: '#F29D0B', background: '#F6F7F8', surface: '#FFFFFF',
      text: '#121A18', textSecondary: '#5F6B68', border: '#E3E8E7',
    });
    expect(darkColors).toMatchObject({
      primary: '#6FB8AC', background: '#0F1816', surface: '#18231F', text: '#F2F6F5', textSecondary: '#A0AEAA', border: '#2A3934',
    });
  });

  it('keeps light and dark themes structurally identical', () => {
    expect(Object.keys(darkColors).sort()).toEqual(Object.keys(lightColors).sort());
    expect(Object.keys(darkTheme).sort()).toEqual(Object.keys(lightTheme).sort());
  });

  it.each<[string, ColorTokens]>([
    ['light', lightColors],
    ['dark', darkColors],
  ])('%s theme body text meets WCAG AA contrast', (_, c) => {
    expect(contrast(c.text, c.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.text, c.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.onPrimary, c.primary)).toBeGreaterThanOrEqual(4.5);
    // Secondary text is used for captions and hints: AA for large text at least.
    expect(contrast(c.textSecondary, c.surface)).toBeGreaterThanOrEqual(3);
  });
});
