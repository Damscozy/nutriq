/**
 * The nine onboarding steps: what each one edits, how it is validated and the body sent to
 * PUT /onboarding/step/{n}. Pure functions so they can be unit-tested.
 */
import type { MealSlotConfig, OnboardingStepBodies, Profile, ProfileMealRoutine } from '@/types/api';
import type { FieldErrors, OnboardingAnswers } from '../models/onboarding';
import {
  validateActivity,
  validateAllergies,
  validateBudget,
  validateGoals,
  validateMealRoutine,
  validateMeasurements,
  validatePersonal,
  validateRestrictions,
} from '../validators/sections';

export const TOTAL_STEPS = 9;
export const REVIEW_STEP = 9;

export interface StepInfo {
  step: number;
  title: string;
  /** Optional steps show a Skip button and save `{}` when skipped. */
  optional: boolean;
}

export const STEPS: StepInfo[] = [
  { step: 1, title: 'About you', optional: false },
  { step: 2, title: 'Body measurements', optional: true },
  { step: 3, title: 'Your goals', optional: false },
  { step: 4, title: 'Activity level', optional: false },
  { step: 5, title: 'Food preferences', optional: false },
  { step: 6, title: 'Restrictions and allergies', optional: false },
  { step: 7, title: 'Meal routine', optional: false },
  { step: 8, title: 'Food budget', optional: true },
  { step: 9, title: 'Review', optional: false },
];

/** Default meal times for 2 to 5 meals a day. Mirrors profiles.DefaultSlots on the server. */
export function defaultSlots(n: 2 | 3 | 4 | 5): MealSlotConfig[] {
  return [
    { slot: 'breakfast', label: 'Breakfast', time: '08:00', enabled: true },
    { slot: 'morning_snack', label: 'Morning snack', time: '10:30', enabled: n >= 5 },
    { slot: 'lunch', label: 'Lunch', time: '13:00', enabled: n >= 3 },
    { slot: 'afternoon_snack', label: 'Afternoon snack', time: '16:00', enabled: n >= 4 },
    { slot: 'dinner', label: 'Dinner', time: '19:00', enabled: true },
  ];
}

/** Keeps meal_frequency consistent with the enabled meals (the API rejects a mismatch). */
export function normaliseRoutine(r: ProfileMealRoutine): ProfileMealRoutine {
  const enabled = r.meal_slots.filter((s) => s.enabled).length;
  const hasCustom = r.meal_slots.some((s) => s.slot === 'custom');
  if (r.meal_frequency != null && (enabled !== r.meal_frequency || hasCustom)) return { ...r, meal_frequency: null };
  return r;
}

/** Answers prefilled from the server profile. The timezone always comes from the device during onboarding. */
export function answersFromProfile(p: Profile, timezone: string): OnboardingAnswers {
  return {
    personal: {
      full_name: p.full_name,
      date_of_birth: p.date_of_birth,
      biological_sex: p.biological_sex,
      country_code: p.country_code || 'NG',
      region: p.region,
      language: p.language || 'en-NG',
      weight_unit: p.weight_unit,
      height_unit: p.height_unit,
    },
    measurements: { height_cm: p.height_cm, weight_kg: p.weight_kg, target_weight_kg: p.target_weight_kg },
    goals: { goal: p.goal, secondary_goals: p.secondary_goals ?? [], goal_description: p.goal_description },
    activity: { activity_level: p.activity_level, exercise_days_per_week: p.exercise_days_per_week, work_routine: p.work_routine },
    preferences: { food_categories: p.food_categories ?? [], cuisines: p.cuisines ?? [], food_preference_notes: p.food_preference_notes },
    restrictions: { dietary_restrictions: p.dietary_restrictions ?? [] },
    allergies: { allergy_status: p.allergy_status, allergies: p.allergies ?? [] },
    mealRoutine: {
      meal_frequency: p.meal_frequency,
      meal_slots: p.meal_slots?.length ? p.meal_slots : defaultSlots(3),
      meal_preferences: p.meal_preferences ?? {},
      wake_time: p.wake_time,
      sleep_time: p.sleep_time,
      timezone,
    },
    budget: {
      budget_period: p.budget_period,
      budget_amount: p.budget_amount,
      budget_min_amount: p.budget_min_amount,
      currency: p.currency || 'NGN',
    },
  };
}

/** Answers for a brand-new user before the server profile has loaded (e.g. offline first launch). */
export function emptyAnswers(fullName: string, timezone: string): OnboardingAnswers {
  return {
    personal: {
      full_name: fullName,
      date_of_birth: null,
      biological_sex: null,
      country_code: 'NG',
      region: null,
      language: 'en-NG',
      weight_unit: 'kg',
      height_unit: 'cm',
    },
    measurements: { height_cm: null, weight_kg: null, target_weight_kg: null },
    goals: { goal: null, secondary_goals: [], goal_description: null },
    activity: { activity_level: null, exercise_days_per_week: null, work_routine: null },
    preferences: { food_categories: [], cuisines: [], food_preference_notes: null },
    restrictions: { dietary_restrictions: [] },
    allergies: { allergy_status: 'unknown', allergies: [] },
    mealRoutine: { meal_frequency: 3, meal_slots: defaultSlots(3), meal_preferences: {}, wake_time: null, sleep_time: null, timezone },
    budget: { budget_period: null, budget_amount: null, budget_min_amount: null, currency: 'NGN' },
  };
}

export function validateStep(step: number, a: OnboardingAnswers): FieldErrors {
  switch (step) {
    case 1:
      return validatePersonal(a.personal);
    case 2:
      return validateMeasurements(a.measurements);
    case 3:
      return validateGoals(a.goals);
    case 4:
      return validateActivity(a.activity);
    case 6:
      return { ...validateRestrictions(a.restrictions), ...validateAllergies(a.allergies) };
    case 7:
      return validateMealRoutine(a.mealRoutine);
    case 8:
      return validateBudget(a.budget);
    default:
      return {};
  }
}

const trimOrNull = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

/** The request body for PUT /onboarding/step/{step}. */
export function stepBody(step: number, a: OnboardingAnswers): OnboardingStepBodies[keyof OnboardingStepBodies] {
  switch (step) {
    case 1:
      return { ...a.personal, full_name: a.personal.full_name.trim(), date_of_birth: a.personal.date_of_birth || null };
    case 2:
      return a.measurements;
    case 3:
      return { ...a.goals, goal_description: trimOrNull(a.goals.goal_description) };
    case 4:
      return a.activity;
    case 5:
      return { ...a.preferences, food_preference_notes: trimOrNull(a.preferences.food_preference_notes) };
    case 6:
      return {
        dietary_restrictions: a.restrictions.dietary_restrictions.map((r) => ({ ...r, details: r.restriction === 'other' ? trimOrNull(r.details) : null })),
        allergy_status: a.allergies.allergy_status,
        allergies: a.allergies.allergy_status === 'has_allergies' ? a.allergies.allergies : [],
      };
    case 7:
      return normaliseRoutine(a.mealRoutine);
    case 8:
      return a.budget;
    default:
      return {};
  }
}

/** Server field errors for step 6 arrive prefixed by section ("allergies.allergy_status"); drop the prefix. */
export function normaliseServerErrors(details: Record<string, string>): FieldErrors {
  const out: FieldErrors = {};
  for (const [k, v] of Object.entries(details)) {
    const key = k.replace(/^(restrictions|allergies)\./, '');
    out[key] = v.charAt(0).toUpperCase() + v.slice(1);
  }
  return out;
}

/** First step whose answers are still missing something required, for the review screen. */
export function firstIncompleteStep(a: OnboardingAnswers): number | null {
  for (const s of [1, 3, 4, 6, 7, 8]) {
    if (Object.keys(validateStep(s, a)).length > 0) return s;
  }
  return null;
}
