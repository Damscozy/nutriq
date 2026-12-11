import { z } from 'zod';

import type {
  ActivityLevel,
  BudgetPeriod,
  DietType,
  Gender,
  Goal,
  MealSlotConfig,
  OnboardingSubmission,
  UnitSystem,
  WorkRoutine,
} from '@/types/api';

export const TOTAL_STEPS = 9;

export interface FoodRef {
  id: string;
  name: string;
}

/** Client-side onboarding draft. Persisted locally and to `PUT /onboarding` so users can resume anywhere. */
export interface OnboardingDraft {
  first_name: string;
  dob_day: string;
  dob_month: string;
  dob_year: string;
  gender: Gender | null;
  country_code: string;
  unit_system: UnitSystem;
  height_cm: number | null;
  weight_kg: number | null;
  target_weight_kg: number | null;
  goal: Goal | null;
  diet_type: DietType | null;
  diet_type_other: string;
  favourite_foods: FoodRef[];
  disliked_foods: FoodRef[];
  excluded_ingredients: string[];
  allergies: string[];
  intolerances: string[];
  preferred_cuisines: string[];
  activity_level: ActivityLevel | null;
  exercise_days_per_week: number | null;
  wake_time: string;
  sleep_time: string;
  work_routine: WorkRoutine | null;
  meal_frequency: 3 | 4 | 5 | 'custom';
  meal_slots: MealSlotConfig[];
  budget_enabled: boolean;
  budget_amount: number | null;
  budget_period: BudgetPeriod;
  currency: string;
  ai_consent: boolean;
}

export function defaultSlots(n: 3 | 4 | 5): MealSlotConfig[] {
  return [
    { slot: 'breakfast', label: 'Breakfast', time: '08:00', enabled: true },
    { slot: 'morning_snack', label: 'Morning snack', time: '10:30', enabled: n >= 5 },
    { slot: 'lunch', label: 'Lunch', time: '13:00', enabled: true },
    { slot: 'afternoon_snack', label: 'Afternoon snack', time: '16:00', enabled: n >= 4 },
    { slot: 'dinner', label: 'Dinner', time: '19:00', enabled: true },
  ];
}

export function emptyDraft(firstName = ''): OnboardingDraft {
  return {
    first_name: firstName,
    dob_day: '',
    dob_month: '',
    dob_year: '',
    gender: null,
    country_code: 'NG',
    unit_system: 'metric',
    height_cm: null,
    weight_kg: null,
    target_weight_kg: null,
    goal: null,
    diet_type: null,
    diet_type_other: '',
    favourite_foods: [],
    disliked_foods: [],
    excluded_ingredients: [],
    allergies: [],
    intolerances: [],
    preferred_cuisines: ['nigerian'],
    activity_level: null,
    exercise_days_per_week: null,
    wake_time: '06:30',
    sleep_time: '22:30',
    work_routine: null,
    meal_frequency: 3,
    meal_slots: defaultSlots(3),
    budget_enabled: false,
    budget_amount: null,
    budget_period: 'daily',
    currency: 'NGN',
    ai_consent: false,
  };
}

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time, e.g. 07:30');

/** Returns `YYYY-MM-DD` when the three parts form a real calendar date, else null. */
export function composeDob(day: string, month: string, year: string): string | null {
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  if (!Number.isInteger(d) || !Number.isInteger(m) || !Number.isInteger(y) || year.length !== 4) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function ageFrom(dob: string, now = new Date()): number {
  const [y, m, d] = dob.split('-').map(Number) as [number, number, number];
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age -= 1;
  return age;
}

type StepErrors = Record<string, string>;

function collect(result: z.ZodSafeParseResult<unknown>): StepErrors {
  if (result.success) return {};
  const errors: StepErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || 'form';
    errors[key] ??= issue.message;
  }
  return errors;
}

/** Validates one step. Returns a map of field → message (empty when valid). Mirrors server rules. */
export function validateStep(step: number, d: OnboardingDraft, now = new Date()): StepErrors {
  switch (step) {
    case 2: {
      const errors = collect(
        z
          .object({
            first_name: z.string().trim().min(1, 'Tell us your first name').max(60),
            height_cm: z.number({ error: 'Enter your height' }).min(50, 'That height looks too low').max(272, 'That height looks too high'),
            weight_kg: z.number({ error: 'Enter your weight' }).min(20, 'That weight looks too low').max(400, 'That weight looks too high'),
            target_weight_kg: z.number().min(20, 'That weight looks too low').max(400, 'That weight looks too high').nullable(),
          })
          .safeParse(d),
      );
      const dob = composeDob(d.dob_day, d.dob_month, d.dob_year);
      if (!dob) errors.dob ??= 'Enter a valid date of birth';
      else {
        const age = ageFrom(dob, now);
        if (age < 13 || age > 120) errors.dob ??= 'You must be at least 13 years old to use NutriQ';
      }
      return errors;
    }
    case 3:
      return d.goal ? {} : { goal: 'Choose a goal to continue' };
    case 4:
      if (!d.diet_type) return { diet_type: 'Choose the option that fits best' };
      if (d.diet_type === 'other' && !d.diet_type_other.trim()) return { diet_type_other: 'Tell us a little about your diet' };
      return {};
    case 5: {
      const fav = new Set(d.favourite_foods.map((f) => f.id));
      return d.disliked_foods.some((f) => fav.has(f.id)) ? { disliked_foods: 'A food can’t be both a favourite and disliked' } : {};
    }
    case 6: {
      const errors = collect(
        z
          .object({
            activity_level: z.string({ error: 'Choose your activity level' }),
            wake_time: clock,
            sleep_time: clock,
            meal_slots: z
              .array(z.object({ label: z.string().trim().min(1, 'Every meal needs a name'), time: clock, enabled: z.boolean() }))
              .refine((s) => s.some((x) => x.enabled), 'Turn on at least one meal'),
          })
          .safeParse(d),
      );
      if (d.activity_level === null) errors.activity_level = 'Choose your activity level';
      return errors;
    }
    case 7:
      if (!d.budget_enabled) return {};
      return d.budget_amount && d.budget_amount > 0 ? {} : { budget_amount: 'Enter an amount, or skip the budget' };
    case 9:
      return d.ai_consent ? {} : { ai_consent: 'Please confirm to continue' };
    default:
      return {};
  }
}

/** First step with errors (used to jump back from the summary), or null when the whole draft is valid. */
export function firstInvalidStep(d: OnboardingDraft): number | null {
  for (let s = 2; s <= 7; s++) if (Object.keys(validateStep(s, d)).length) return s;
  return null;
}

/** Converts a valid draft into the contract's OnboardingSubmission. Metric units are always sent. */
export function buildSubmission(d: OnboardingDraft, timezone: string): OnboardingSubmission {
  const dob = composeDob(d.dob_day, d.dob_month, d.dob_year);
  return {
    profile: {
      first_name: d.first_name.trim(),
      date_of_birth: dob,
      gender: d.gender,
      country_code: d.country_code,
      height_cm: d.height_cm,
      weight_kg: d.weight_kg,
      target_weight_kg: d.target_weight_kg,
      unit_system: d.unit_system,
      goal: d.goal,
      diet_type: d.diet_type,
      diet_type_other: d.diet_type === 'other' ? d.diet_type_other.trim() : null,
      activity_level: d.activity_level,
      exercise_days_per_week: d.exercise_days_per_week,
      wake_time: d.wake_time,
      sleep_time: d.sleep_time,
      work_routine: d.work_routine,
      meal_frequency: d.meal_frequency === 'custom' ? null : d.meal_frequency,
      meal_slots: d.meal_slots.map((s) => ({ ...s, label: s.label.trim() })),
      budget_amount: d.budget_enabled ? d.budget_amount : null,
      budget_period: d.budget_enabled ? d.budget_period : null,
      currency: d.currency,
      timezone,
    },
    preferences: {
      favourite_food_ids: d.favourite_foods.map((f) => f.id),
      disliked_food_ids: d.disliked_foods.map((f) => f.id),
      excluded_ingredients: d.excluded_ingredients,
      allergies: d.allergies,
      intolerances: d.intolerances,
      preferred_cuisines: d.preferred_cuisines,
    },
  };
}

/** Restores a draft from untrusted storage/server JSON, falling back to defaults for missing fields. */
export function hydrateDraft(raw: unknown, firstName: string): OnboardingDraft {
  const base = emptyDraft(firstName);
  if (!raw || typeof raw !== 'object') return base;
  const merged = { ...base, ...(raw as Partial<OnboardingDraft>) };
  if (!Array.isArray(merged.meal_slots) || merged.meal_slots.length === 0) merged.meal_slots = base.meal_slots;
  return merged;
}
