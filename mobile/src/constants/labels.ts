import type { ActivityLevel, DietType, Goal, WorkRoutine } from '@/types/api';

export const GOALS: { value: Goal; label: string; description: string }[] = [
  { value: 'lose_weight', label: 'Lose weight', description: 'A gentle calorie deficit with filling meals' },
  { value: 'gain_weight', label: 'Gain weight', description: 'Energy-dense, affordable meals' },
  { value: 'maintain_weight', label: 'Maintain weight', description: 'Balanced meals at your energy needs' },
  { value: 'build_muscle', label: 'Build muscle', description: 'Higher protein to support training' },
  { value: 'improve_nutrition', label: 'Improve general nutrition', description: 'More variety, fibre and nutrients' },
  { value: 'healthier_habits', label: 'Develop healthier habits', description: 'Regular meals and better routines' },
];

export const DIETS: { value: DietType; label: string; description: string }[] = [
  { value: 'omnivore', label: 'Omnivore', description: 'I eat everything' },
  { value: 'flexitarian', label: 'Flexitarian', description: 'Mostly plants, some meat or fish' },
  { value: 'pescatarian', label: 'Pescatarian', description: 'Fish and seafood, no meat' },
  { value: 'vegetarian', label: 'Vegetarian', description: 'No meat or fish' },
  { value: 'vegan', label: 'Vegan', description: 'No animal products' },
  { value: 'other', label: 'Other', description: 'Tell us about it' },
];

export const ACTIVITY_LEVELS: { value: ActivityLevel; label: string; description: string }[] = [
  { value: 'sedentary', label: 'Mostly sitting', description: 'Little or no exercise' },
  { value: 'light', label: 'Lightly active', description: 'Light exercise 1–3 days a week' },
  { value: 'moderate', label: 'Moderately active', description: 'Exercise 3–5 days a week' },
  { value: 'active', label: 'Very active', description: 'Hard exercise 6–7 days a week' },
  { value: 'very_active', label: 'Extremely active', description: 'Physical job or training twice a day' },
];

export const WORK_ROUTINES: { value: WorkRoutine; label: string }[] = [
  { value: 'office_day', label: 'Office, daytime' },
  { value: 'remote', label: 'Work from home' },
  { value: 'shift_work', label: 'Shift work' },
  { value: 'physical_labour', label: 'Physical work' },
  { value: 'student', label: 'Student' },
  { value: 'not_working', label: 'Not working' },
];

export const ALLERGENS: { value: string; label: string }[] = [
  { value: 'peanut', label: 'Groundnut / peanut' },
  { value: 'tree_nut', label: 'Tree nuts' },
  { value: 'egg', label: 'Egg' },
  { value: 'milk', label: 'Milk' },
  { value: 'fish', label: 'Fish' },
  { value: 'shellfish', label: 'Shellfish & crayfish' },
  { value: 'soy', label: 'Soy' },
  { value: 'wheat_gluten', label: 'Wheat / gluten' },
  { value: 'sesame', label: 'Sesame' },
];

export const INTOLERANCES: { value: string; label: string }[] = [
  { value: 'lactose', label: 'Lactose' },
  { value: 'gluten', label: 'Gluten' },
  { value: 'fructose', label: 'Fructose' },
  { value: 'caffeine', label: 'Caffeine' },
];

export const CUISINES: { value: string; label: string }[] = [
  { value: 'nigerian', label: 'Nigerian' },
  { value: 'west_african', label: 'West African' },
  { value: 'continental', label: 'Continental' },
  { value: 'asian', label: 'Asian' },
  { value: 'mediterranean', label: 'Mediterranean' },
];

export const COUNTRIES: { code: string; name: string; currency: string }[] = [
  { code: 'NG', name: 'Nigeria', currency: 'NGN' },
  { code: 'GH', name: 'Ghana', currency: 'GHS' },
  { code: 'KE', name: 'Kenya', currency: 'KES' },
  { code: 'ZA', name: 'South Africa', currency: 'ZAR' },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP' },
  { code: 'US', name: 'United States', currency: 'USD' },
];

export const CURRENCIES = ['NGN', 'GHS', 'KES', 'ZAR', 'GBP', 'USD', 'EUR'] as const;

export function labelFor<T extends string>(list: { value: T; label: string }[], v: T | null | undefined): string {
  return list.find((x) => x.value === v)?.label ?? '—';
}
