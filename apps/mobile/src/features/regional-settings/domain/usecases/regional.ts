import type { Currency, DateFormat, Profile, Region, VolumeUnit } from '@/types/api';

import type { RegionRepository } from '../repositories/RegionRepository';

/** Money arrives as integer minor units; the currency's ISO 4217 exponent says where the decimal point goes. */
export function formatMinor(amountMinor: number, currency: Pick<Currency, 'code' | 'minor_unit'>, locale = 'en-NG'): string {
  const major = amountMinor / 10 ** currency.minor_unit;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currency.code,
      minimumFractionDigits: currency.minor_unit,
      maximumFractionDigits: currency.minor_unit,
    }).format(major);
  } catch {
    return `${currency.code} ${major.toFixed(currency.minor_unit)}`;
  }
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Formats a calendar date in one of the supported regional patterns. */
export function formatDateAs(d: Date, format: DateFormat): string {
  const dd = pad(d.getDate());
  const mm = pad(d.getMonth() + 1);
  const yyyy = String(d.getFullYear());
  switch (format) {
    case 'MM/DD/YYYY':
      return `${mm}/${dd}/${yyyy}`;
    case 'YYYY-MM-DD':
      return `${yyyy}-${mm}-${dd}`;
    case 'YYYY/MM/DD':
      return `${yyyy}/${mm}/${dd}`;
    default:
      return `${dd}/${mm}/${yyyy}`;
  }
}

/** The user's override wins; otherwise the region's format; otherwise day-first. */
export function effectiveDateFormat(profile: Pick<Profile, 'date_format' | 'country_code'>, regions: Region[] | undefined): DateFormat {
  return profile.date_format ?? regions?.find((r) => r.country_code === profile.country_code)?.date_format ?? 'DD/MM/YYYY';
}

const ML_PER_FL_OZ = 29.5735;

/** Hydration is stored in ml; fl_oz is display only (US fluid ounce). */
export function formatVolume(ml: number, unit: VolumeUnit): string {
  if (unit === 'fl_oz') return `${Math.round((ml / ML_PER_FL_OZ) * 10) / 10} fl oz`;
  return `${Math.round(ml)} ml`;
}

export interface RegionDefaults {
  currency: string;
  language: string;
  weight_unit: 'kg' | 'lb';
  height_unit: 'cm' | 'ft_in';
  volume_unit: VolumeUnit;
}

export function defaultsFor(region: Region): RegionDefaults {
  const imperial = region.measurement_system === 'imperial';
  return {
    currency: region.default_currency,
    language: region.default_language,
    weight_unit: imperial ? 'lb' : 'kg',
    height_unit: imperial ? 'ft_in' : 'cm',
    volume_unit: imperial ? 'fl_oz' : 'ml',
  };
}

/** What would change if the user adopts the region's defaults (only fields that differ). */
export function defaultChanges(profile: Profile, region: Region): Partial<RegionDefaults> {
  const d = defaultsFor(region);
  const out: Partial<RegionDefaults> = {};
  if (profile.currency !== d.currency) out.currency = d.currency;
  if (profile.language !== d.language) out.language = d.language;
  if (profile.weight_unit !== d.weight_unit) out.weight_unit = d.weight_unit;
  if (profile.height_unit !== d.height_unit) out.height_unit = d.height_unit;
  if (profile.volume_unit !== d.volume_unit) out.volume_unit = d.volume_unit;
  return out;
}

/** What the person should know about foods from this country, if anything. */
export function coverageNote(r: Region): string | null {
  if (r.status !== 'beta') return null;
  return r.food_coverage === 'none' ? 'Beta: local foods for this country are not in the catalogue yet.' : 'Beta: some local foods are still missing.';
}

/** What to save, by part of the profile, to move to a region. */
export function regionChange(profile: Profile, region: Region, adoptDefaults: boolean) {
  const { currency, volume_unit, ...personal } = adoptDefaults ? defaultChanges(profile, region) : {};
  return {
    personal: {
      country_code: region.country_code,
      // A Nigerian state code means nothing elsewhere.
      ...(region.country_code !== profile.country_code ? { region: null } : {}),
      ...personal,
    },
    budget: currency ? { currency } : null,
    settings: volume_unit ? { volume_unit } : null,
  };
}

export function createRegionUseCases(repo: RegionRepository) {
  return { catalogue: (signal?: AbortSignal) => repo.catalogue(signal) };
}
