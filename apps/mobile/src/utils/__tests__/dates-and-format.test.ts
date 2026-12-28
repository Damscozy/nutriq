import { addDaysISO, longDate, nextMonday, parseISODate, shortDay } from '../dates';
import { clock12, deviceTimezone, formatGrams, formatKcal, formatMoney, greetingFor, hhmm, todayISO } from '../format';

describe('dates utils', () => {
  it('parses and adds ISO dates', () => {
    const d = parseISODate('2026-12-28');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(11);
    expect(d.getDate()).toBe(28);
    expect(addDaysISO('2026-12-28', 4)).toBe('2027-01-01');
  });

  it('formats shortDay, longDate, and nextMonday', () => {
    const s = shortDay('2026-12-28');
    expect(s.day).toBe('28');
    expect(s.weekday.length).toBeGreaterThan(0);
    expect(longDate('2026-12-28')).toContain('28');

    // 2026-12-28 is a Monday, so nextMonday returns the following Monday (2027-01-04)
    expect(nextMonday('2026-12-28')).toBe('2027-01-04');
    // 2026-12-27 is a Sunday, so nextMonday returns 2026-12-28
    expect(nextMonday('2026-12-27')).toBe('2026-12-28');
  });
});

describe('format utils', () => {
  it('formats money, kcal, and grams', () => {
    expect(formatMoney(1500, 'USD', 'en-US')).toContain('1,500');
    expect(formatMoney(500, 'INVALID_CURRENCY')).toBe('INVALID_CURRENCY 500');
    expect(formatKcal(1850.4)).toContain('kcal');
    expect(formatGrams(42.6)).toBe('43 g');
  });

  it('formats dates, greetings, timezone, and clocks', () => {
    expect(todayISO(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(greetingFor(new Date(2026, 0, 5, 9, 0))).toBe('Good morning');
    expect(greetingFor(new Date(2026, 0, 5, 14, 0))).toBe('Good afternoon');
    expect(greetingFor(new Date(2026, 0, 5, 20, 0))).toBe('Good evening');
    expect(deviceTimezone().length).toBeGreaterThan(0);
    expect(hhmm(new Date(2026, 0, 5, 7, 5))).toBe('07:05');
    expect(clock12('00:05')).toBe('12:05 AM');
    expect(clock12('13:00')).toBe('1:00 PM');
  });
});
