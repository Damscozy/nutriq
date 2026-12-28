import type {
  ProfileActivity,
  ProfileAllergies,
  ProfileBudget,
  ProfileFoodPreferences,
  ProfileGoals,
  ProfileMealRoutine,
  ProfileMeasurements,
  ProfilePersonal,
  ProfileRestrictions,
} from '@/types/api';

/**
 * Every onboarding answer, in the API's own section shapes so the same editors serve onboarding and profile
 * editing. `personal.date_of_birth` may hold a partly typed date while editing; validation rejects it before saving.
 */
export interface OnboardingAnswers {
  personal: ProfilePersonal;
  measurements: ProfileMeasurements;
  goals: ProfileGoals;
  activity: ProfileActivity;
  preferences: ProfileFoodPreferences;
  restrictions: ProfileRestrictions;
  allergies: ProfileAllergies;
  mealRoutine: ProfileMealRoutine;
  budget: ProfileBudget;
}

export type AnswerKey = keyof OnboardingAnswers;

/** Field name → message, using the API's field names (e.g. `height_cm`, `allergies`). */
export type FieldErrors = Record<string, string>;

/** Props every section editor takes, in onboarding and in profile editing. */
export interface SectionEditorProps<T> {
  value: T;
  onChange: (patch: Partial<T>) => void;
  errors: FieldErrors;
}
