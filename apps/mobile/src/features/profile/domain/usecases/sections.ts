import { ApiError } from '@/core/domain/errors';
import type { FieldErrors, OnboardingAnswers } from '@/features/onboarding/domain/models/onboarding';
import { normaliseRoutine, normaliseServerErrors } from '@/features/onboarding/domain/usecases/steps';
import {
  validateActivity,
  validateAllergies,
  validateBudget,
  validateGoals,
  validateMealRoutine,
  validateMeasurements,
  validatePersonal,
  validateRestrictions,
} from '@/features/onboarding/domain/validators/sections';
import type { ProfileSection } from '@/types/api';

type Validate = (a: OnboardingAnswers) => FieldErrors;

/** Profile section to its onboarding answers, title and checks. */
const SECTIONS: Record<ProfileSection, { key: keyof OnboardingAnswers; title: string; validate: Validate }> = {
  personal: { key: 'personal', title: 'About you', validate: (a) => validatePersonal(a.personal) },
  measurements: { key: 'measurements', title: 'Measurements', validate: (a) => validateMeasurements(a.measurements) },
  goals: { key: 'goals', title: 'Goals', validate: (a) => validateGoals(a.goals) },
  activity: { key: 'activity', title: 'Activity', validate: (a) => validateActivity(a.activity) },
  preferences: { key: 'preferences', title: 'Food preferences', validate: () => ({}) },
  restrictions: { key: 'restrictions', title: 'Dietary restrictions', validate: (a) => validateRestrictions(a.restrictions) },
  allergies: { key: 'allergies', title: 'Allergies', validate: (a) => validateAllergies(a.allergies) },
  'meal-routine': { key: 'mealRoutine', title: 'Meal routine', validate: (a) => validateMealRoutine(a.mealRoutine) },
  budget: { key: 'budget', title: 'Budget', validate: (a) => validateBudget(a.budget) },
};

export const isProfileSection = (s: string): s is ProfileSection => s in SECTIONS;
export const sectionTitle = (s: ProfileSection): string => SECTIONS[s].title;
export const validateSection = (s: ProfileSection, answers: OnboardingAnswers): FieldErrors => SECTIONS[s].validate(answers);

/** What to send for a section. */
export function sectionBody(section: ProfileSection, answers: OnboardingAnswers): object {
  if (section === 'meal-routine') return normaliseRoutine(answers.mealRoutine);
  if (section === 'allergies' && answers.allergies.allergy_status !== 'has_allergies') return { ...answers.allergies, allergies: [] };
  return answers[SECTIONS[section].key];
}

/** Why saving failed: messages for the fields, and one for the form. */
export function saveFailure(e: unknown): { fields: FieldErrors | null; message: string } {
  if (e instanceof ApiError) return e.status === 422 ? { fields: normaliseServerErrors(e.details), message: e.message } : { fields: null, message: e.userMessage };
  return { fields: null, message: 'Something went wrong. Please try again.' };
}
