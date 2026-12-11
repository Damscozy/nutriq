/**
 * Client-side checks that mirror the API's section rules (services/api/internal/profiles/model.go), so most mistakes
 * are caught before a request. The server stays the authority: its 422 details are shown the same way.
 */
import { NIGERIAN_STATES } from '@/constants/profile-options';
import type {
  ProfileActivity,
  ProfileAllergies,
  ProfileBudget,
  ProfileGoals,
  ProfileMealRoutine,
  ProfileMeasurements,
  ProfilePersonal,
  ProfileRestrictions,
} from '@/types/api';
import type { FieldErrors } from '../types';

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const STATE_CODES = new Set(NIGERIAN_STATES.map((s) => s.code));

/** Builds YYYY-MM-DD from day/month/year text, or null when it is not a real calendar date. */
export function composeDob(day: string, month: string, year: string): string | null {
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  if (!/^\d{1,2}$/.test(day.trim()) || !/^\d{1,2}$/.test(month.trim()) || !/^\d{4}$/.test(year.trim())) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Splits a stored date (complete or partly typed "YYYY-MM-DD") back into its three fields. */
export function splitDob(value: string | null): { day: string; month: string; year: string } {
  if (!value) return { day: '', month: '', year: '' };
  const [year = '', month = '', day = ''] = value.split('-');
  return { day, month, year };
}

export function ageOn(dob: string, now: Date): number {
  const [y, m, d] = dob.split('-').map(Number) as [number, number, number];
  let age = now.getUTCFullYear() - y;
  if (now.getUTCMonth() + 1 < m || (now.getUTCMonth() + 1 === m && now.getUTCDate() < d)) age -= 1;
  return age;
}

export function validatePersonal(s: ProfilePersonal, now = new Date()): FieldErrors {
  const e: FieldErrors = {};
  if (!s.full_name.trim()) e.full_name = 'Enter your full name';
  else if (s.full_name.trim().length > 100) e.full_name = 'That name is too long';
  if (s.date_of_birth) {
    const { day, month, year } = splitDob(s.date_of_birth);
    const dob = composeDob(day, month, year);
    if (!dob) e.date_of_birth = 'Enter a real date, for example 14 / 03 / 1995';
    else {
      const age = ageOn(dob, now);
      if (age < 13) e.date_of_birth = 'You need to be at least 13 to use NutriQ';
      else if (age > 120) e.date_of_birth = 'Check the year';
    }
  }
  if (!/^[A-Z]{2}$/.test(s.country_code)) e.country_code = 'Choose your country';
  if (s.country_code === 'NG' && s.region && !STATE_CODES.has(s.region)) e.region = 'Choose a Nigerian state or the FCT';
  return e;
}

const between = (v: number | null, lo: number, hi: number) => v == null || (v >= lo && v <= hi);

export function validateMeasurements(s: ProfileMeasurements): FieldErrors {
  const e: FieldErrors = {};
  if (!between(s.height_cm, 50, 272)) e.height_cm = 'Enter a height between 50 and 272 cm (1′8″ and 8′11″)';
  if (!between(s.weight_kg, 20, 400)) e.weight_kg = 'Enter a weight between 20 and 400 kg (44 and 880 lb)';
  if (!between(s.target_weight_kg, 20, 400)) e.target_weight_kg = 'Enter a target between 20 and 400 kg (44 and 880 lb)';
  return e;
}

export function validateGoals(s: ProfileGoals): FieldErrors {
  const e: FieldErrors = {};
  if (!s.goal) e.goal = 'Choose your main goal';
  if ((s.goal_description ?? '').length > 500) e.goal_description = 'Keep this under 500 characters';
  return e;
}

export function validateActivity(s: ProfileActivity): FieldErrors {
  return s.activity_level ? {} : { activity_level: 'Choose the option closest to a typical week' };
}

export function validateRestrictions(s: ProfileRestrictions): FieldErrors {
  const other = s.dietary_restrictions.find((r) => r.restriction === 'other');
  if (other && !(other.details ?? '').trim()) return { dietary_restrictions: 'Describe your other restriction' };
  return {};
}

export function validateAllergies(s: ProfileAllergies): FieldErrors {
  if (s.allergy_status === 'unknown') return { allergy_status: 'Tell us whether you have any food allergies' };
  if (s.allergy_status === 'has_allergies' && s.allergies.length === 0) return { allergies: 'Add at least one allergy, or choose “No known food allergies”' };
  if (s.allergies.some((a) => a.allergen === 'custom' && !(a.custom_name ?? '').trim())) return { allergies: 'Name each allergy you added' };
  return {};
}

export function validateMealRoutine(s: ProfileMealRoutine): FieldErrors {
  const e: FieldErrors = {};
  const enabled = s.meal_slots.filter((m) => m.enabled);
  if (enabled.length === 0) e.meal_slots = 'Keep at least one meal';
  else if (s.meal_slots.some((m) => m.enabled && !CLOCK.test(m.time))) e.meal_slots = 'Use 24-hour times like 07:30 or 19:00';
  else if (s.meal_slots.some((m) => m.enabled && !m.label.trim())) e.meal_slots = 'Give every meal a name';
  if (s.wake_time && !CLOCK.test(s.wake_time)) e.wake_time = 'Use a 24-hour time like 06:30';
  if (s.sleep_time && !CLOCK.test(s.sleep_time)) e.sleep_time = 'Use a 24-hour time like 22:30';
  return e;
}

export function validateBudget(s: ProfileBudget): FieldErrors {
  const e: FieldErrors = {};
  if (s.budget_period && (s.budget_amount == null || !(s.budget_amount > 0))) e.budget_amount = 'Enter an amount greater than zero';
  if (s.budget_min_amount != null && s.budget_amount != null && s.budget_min_amount > s.budget_amount) e.budget_amount = 'The upper amount must be at least the lower amount';
  if (!/^[A-Z]{3}$/.test(s.currency)) e.currency = 'Choose a currency';
  return e;
}
