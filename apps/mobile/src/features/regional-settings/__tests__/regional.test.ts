import type { Profile, Region } from '@/types/api';

import { defaultChanges, effectiveDateFormat, formatDateAs, formatMinor, formatVolume } from '../domain/usecases/regional';

const us: Region = {
  country_code: 'US', name: 'United States', default_currency: 'USD', default_language: 'en-US', supported_languages: ['en-US'],
  default_timezone: 'America/New_York', measurement_system: 'imperial', date_format: 'MM/DD/YYYY', first_day_of_week: 0,
  status: 'beta', food_coverage: 'partial', sort_order: 60, updated_at: '',
};

describe('regional formatting', () => {
  it('formats integer minor units with the currency exponent', () => {
    expect(formatMinor(123450, { code: 'USD', minor_unit: 2 }, 'en-US')).toBe('$1,234.50');
    expect(formatMinor(5, { code: 'XXX', minor_unit: 0 }, 'en-US')).toMatch(/5/);
  });

  it('formats dates in every supported pattern', () => {
    const d = new Date(2026, 0, 9);
    expect(formatDateAs(d, 'DD/MM/YYYY')).toBe('09/01/2026');
    expect(formatDateAs(d, 'MM/DD/YYYY')).toBe('01/09/2026');
    expect(formatDateAs(d, 'YYYY-MM-DD')).toBe('2026-01-09');
    expect(formatDateAs(d, 'YYYY/MM/DD')).toBe('2026/01/09');
  });

  it('prefers the user override, then the region, then day-first', () => {
    expect(effectiveDateFormat({ date_format: 'YYYY-MM-DD', country_code: 'US' }, [us])).toBe('YYYY-MM-DD');
    expect(effectiveDateFormat({ date_format: null, country_code: 'US' }, [us])).toBe('MM/DD/YYYY');
    expect(effectiveDateFormat({ date_format: null, country_code: 'FR' }, [us])).toBe('DD/MM/YYYY');
  });

  it('converts stored ml for display only', () => {
    expect(formatVolume(500, 'ml')).toBe('500 ml');
    expect(formatVolume(500, 'fl_oz')).toBe('16.9 fl oz');
  });

  it('lists only the defaults that differ from the profile', () => {
    const p = { currency: 'NGN', language: 'en-NG', weight_unit: 'kg', height_unit: 'cm', volume_unit: 'ml' } as Profile;
    expect(defaultChanges(p, us)).toEqual({ currency: 'USD', language: 'en-US', weight_unit: 'lb', height_unit: 'ft_in', volume_unit: 'fl_oz' });
    expect(defaultChanges({ ...p, currency: 'USD', language: 'en-US', weight_unit: 'lb', height_unit: 'ft_in', volume_unit: 'fl_oz' }, us)).toEqual({});
  });
});
