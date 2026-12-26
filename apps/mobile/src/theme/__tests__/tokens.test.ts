import { darkColors, darkTheme, fieldFor, lightColors, lightTheme, readableOn, type ColorTokens } from '../tokens';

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
    expect(lightColors).toMatchObject({ primary: '#076336', background: '#FAF9FC', surface: '#FFFFFF', text: '#2A1533', accent: '#FFC933' });
    expect(darkColors).toMatchObject({ primary: '#7BDC8F', background: '#1C1023', surface: '#2B1B34', text: '#F8F3FB', accent: '#FFC933' });
  });

  it.each([lightTheme, darkTheme])('keeps text and actions readable on every colour field ($scheme)', ({ colors, fields }) => {
    for (const field of Object.values(fields)) {
      expect(contrast(colors.text, field)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.textSecondary, field)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.primary, field)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.error, field)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('gives a key the same field every time', () => {
    expect(fieldFor('jollof')).toBe(fieldFor('jollof'));
    expect(Object.keys(lightTheme.fields)).toContain(fieldFor(''));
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
    expect(contrast(c.textSecondary, c.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.textSecondary, c.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.onSecondary, c.secondary)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.error, c.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.warning, c.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('picks readable text for coloured tiles', () => {
    expect(readableOn('#FFC933')).toBe('#2A1533');
    expect(readableOn('#076336')).toBe('#FFFFFF');
  });
});
