import { cmToFeetInches, feetInchesToCm, formatHeight, formatWeight, kgToLb, lbToKg } from '../units';
import { formatMoney, greetingFor, todayISO } from '../format';

describe('units', () => {
  it('round-trips height and weight', () => {
    expect(cmToFeetInches(178)).toEqual({ feet: 5, inches: 10 });
    expect(feetInchesToCm(5, 10)).toBe(177.8);
    expect(kgToLb(64)).toBe(141.1);
    expect(lbToKg(141.1)).toBe(64);
  });
  it('formats for each unit system', () => {
    expect(formatWeight(64, 'metric')).toBe('64 kg');
    expect(formatWeight(null, 'metric')).toBe('—');
    expect(formatHeight(178, 'imperial')).toBe('5′ 10″');
  });
});

describe('format', () => {
  it('formats local currency', () => {
    expect(formatMoney(4000, 'NGN')).toMatch(/4,000/);
  });
  it('greets by time of day and formats dates', () => {
    expect(greetingFor(new Date(2026, 0, 1, 8))).toBe('Good morning');
    expect(greetingFor(new Date(2026, 0, 1, 20))).toBe('Good evening');
    expect(todayISO(new Date(2026, 11, 1))).toBe('2026-12-01');
  });
});
