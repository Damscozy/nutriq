/**
 * Option lists for onboarding and profile editing. Values match the API contract
 * (packages/api-contracts); labels are what users see.
 */
import type {
  ActivityLevel,
  AllergenCode,
  AllergySeverity,
  BiologicalSex,
  BudgetPeriod,
  FoodCategoryPreference,
  Goal,
  MealSize,
  RestrictionCode,
  SecondaryGoal,
  SnackPreference,
  WorkRoutine,
} from '@/types/api';

export interface Option<T extends string> {
  value: T;
  label: string;
  description?: string;
  /** Emoji shown on option cards and tiles (decorative; hidden from screen readers). */
  icon?: string;
}

export const BIOLOGICAL_SEXES: Option<BiologicalSex>[] = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
];

/** ISO 3166-2:NG codes: 36 states plus the Federal Capital Territory. Same list the API validates against. */
export const NIGERIAN_STATES: { code: string; name: string }[] = [
  { code: 'AB', name: 'Abia' },
  { code: 'AD', name: 'Adamawa' },
  { code: 'AK', name: 'Akwa Ibom' },
  { code: 'AN', name: 'Anambra' },
  { code: 'BA', name: 'Bauchi' },
  { code: 'BY', name: 'Bayelsa' },
  { code: 'BE', name: 'Benue' },
  { code: 'BO', name: 'Borno' },
  { code: 'CR', name: 'Cross River' },
  { code: 'DE', name: 'Delta' },
  { code: 'EB', name: 'Ebonyi' },
  { code: 'ED', name: 'Edo' },
  { code: 'EK', name: 'Ekiti' },
  { code: 'EN', name: 'Enugu' },
  { code: 'FC', name: 'Federal Capital Territory (Abuja)' },
  { code: 'GO', name: 'Gombe' },
  { code: 'IM', name: 'Imo' },
  { code: 'JI', name: 'Jigawa' },
  { code: 'KD', name: 'Kaduna' },
  { code: 'KN', name: 'Kano' },
  { code: 'KT', name: 'Katsina' },
  { code: 'KE', name: 'Kebbi' },
  { code: 'KO', name: 'Kogi' },
  { code: 'KW', name: 'Kwara' },
  { code: 'LA', name: 'Lagos' },
  { code: 'NA', name: 'Nasarawa' },
  { code: 'NI', name: 'Niger' },
  { code: 'OG', name: 'Ogun' },
  { code: 'ON', name: 'Ondo' },
  { code: 'OS', name: 'Osun' },
  { code: 'OY', name: 'Oyo' },
  { code: 'PL', name: 'Plateau' },
  { code: 'RI', name: 'Rivers' },
  { code: 'SO', name: 'Sokoto' },
  { code: 'TA', name: 'Taraba' },
  { code: 'YO', name: 'Yobe' },
  { code: 'ZA', name: 'Zamfara' },
];

export const COUNTRIES: { code: string; name: string; currency: string }[] = [
  { code: 'NG', name: 'Nigeria', currency: 'NGN' },
  { code: 'GH', name: 'Ghana', currency: 'GHS' },
  { code: 'KE', name: 'Kenya', currency: 'KES' },
  { code: 'ZA', name: 'South Africa', currency: 'ZAR' },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP' },
  { code: 'US', name: 'United States', currency: 'USD' },
];

export const LANGUAGES: Option<string>[] = [
  { value: 'en-NG', label: 'English (Nigeria)' },
  { value: 'en-GB', label: 'English (UK)' },
  { value: 'en-US', label: 'English (US)' },
];

export const CURRENCIES = ['NGN', 'GHS', 'KES', 'ZAR', 'GBP', 'USD', 'EUR'] as const;

export const GOALS: Option<Goal>[] = [
  { value: 'lose_weight', label: 'Lose weight', description: 'Filling, balanced meals to support gradual change', icon: 'flame' },
  { value: 'gain_weight', label: 'Gain weight', description: 'Energy-dense, affordable meals', icon: 'plate' },
  { value: 'maintain_weight', label: 'Maintain weight', description: 'Balanced meals at your energy needs', icon: 'scale' },
  { value: 'build_muscle', label: 'Build muscle', description: 'Protein-rich meals to support training', icon: 'muscle' },
  { value: 'healthier_habits', label: 'General healthy eating', description: 'Regular meals and better routines', icon: 'avocado' },
  { value: 'improve_nutrition', label: 'Balanced nutrition', description: 'More variety, fibre and nutrients', icon: 'carrot' },
];

export const SECONDARY_GOALS: Option<SecondaryGoal>[] = [
  { value: 'meal_consistency', label: 'Eat at regular times' },
  { value: 'more_fruit_veg', label: 'More fruit and vegetables' },
  { value: 'more_protein', label: 'More protein' },
  { value: 'hydration', label: 'Drink more water' },
  { value: 'less_processed', label: 'Less processed food' },
  { value: 'manage_spending', label: 'Spend less on food' },
  { value: 'healthier_habits', label: 'Build healthier habits' },
];

export const ACTIVITY_LEVELS: Option<ActivityLevel>[] = [
  { value: 'sedentary', label: 'Sedentary', description: 'Mostly sitting during the day, with little or no planned exercise.', icon: 'active1' },
  { value: 'light', label: 'Lightly active', description: 'Some walking or light exercise, 1 to 3 days a week.', icon: 'active2' },
  { value: 'moderate', label: 'Moderately active', description: 'Exercise or an active job, 3 to 5 days a week.', icon: 'active3' },
  { value: 'active', label: 'Very active', description: 'Hard exercise or physical work, 6 to 7 days a week.', icon: 'active4' },
  { value: 'very_active', label: 'Extremely active', description: 'Heavy physical work, or training twice a day.', icon: 'active5' },
];

export const WORK_ROUTINES: Option<WorkRoutine>[] = [
  { value: 'office_day', label: 'Office, daytime' },
  { value: 'remote', label: 'Work from home' },
  { value: 'shift_work', label: 'Shift work' },
  { value: 'physical_labour', label: 'Physical work' },
  { value: 'student', label: 'Student' },
  { value: 'not_working', label: 'Not working' },
];

export const FOOD_CATEGORIES: Option<FoodCategoryPreference>[] = [
  { value: 'nigerian', label: 'Nigerian dishes' },
  { value: 'african', label: 'Other African dishes' },
  { value: 'continental', label: 'Continental' },
  { value: 'vegetarian', label: 'Vegetarian meals' },
  { value: 'vegan', label: 'Vegan meals' },
  { value: 'seafood', label: 'Seafood' },
  { value: 'meat_poultry', label: 'Meat and poultry' },
  { value: 'dairy', label: 'Dairy' },
  { value: 'fruits_vegetables', label: 'Fruits and vegetables' },
  { value: 'grains_cereals', label: 'Grains and cereals' },
];

export const DIETARY_RESTRICTIONS: Option<RestrictionCode>[] = [
  { value: 'vegetarian', label: 'Vegetarian', description: 'No meat or fish', icon: 'carrot' },
  { value: 'vegan', label: 'Vegan', description: 'No animal products', icon: 'leaf' },
  { value: 'pescatarian', label: 'Pescatarian', description: 'Fish and seafood, no meat', icon: 'fish' },
  { value: 'halal', label: 'Halal', icon: 'moon' },
  { value: 'gluten_free', label: 'Gluten-free', icon: 'wheat' },
  { value: 'dairy_free', label: 'Dairy-free', icon: 'milk' },
  { value: 'low_sodium', label: 'Low sodium', icon: 'salt' },
  { value: 'other', label: 'Other', description: 'Tell us about it', icon: 'pencil' },
];

export const ALLERGENS: Option<Exclude<AllergenCode, 'custom'>>[] = [
  { value: 'peanut', label: 'Groundnut / peanut', icon: 'peanut' },
  { value: 'tree_nut', label: 'Tree nuts', icon: 'nut' },
  { value: 'milk', label: 'Milk', icon: 'milk' },
  { value: 'egg', label: 'Egg', icon: 'egg' },
  { value: 'fish', label: 'Fish', icon: 'fish' },
  { value: 'shellfish', label: 'Shellfish and crayfish', icon: 'shrimp' },
  { value: 'soy', label: 'Soy', icon: 'beans' },
  { value: 'wheat', label: 'Wheat / gluten', icon: 'wheat' },
];

export const ALLERGY_SEVERITIES: Option<AllergySeverity>[] = [
  { value: 'unknown', label: 'Not sure' },
  { value: 'mild', label: 'Mild' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'severe', label: 'Severe' },
];

export const MEAL_SIZES: Option<MealSize>[] = [
  { value: 'skip', label: 'Usually skip' },
  { value: 'light', label: 'Light' },
  { value: 'regular', label: 'Regular' },
  { value: 'heavy', label: 'Heavy' },
];

export const SNACK_PREFERENCES: Option<SnackPreference>[] = [
  { value: 'none', label: 'No snacks' },
  { value: 'one', label: 'One a day' },
  { value: 'two', label: 'Two a day' },
  { value: 'flexible', label: 'When hungry' },
];

export const BUDGET_PERIODS: Option<BudgetPeriod>[] = [
  { value: 'daily', label: 'Per day' },
  { value: 'weekly', label: 'Per week' },
  { value: 'monthly', label: 'Per month' },
];

/** Suggested NGN ranges per period. Starting points for the user to adjust, never price guarantees. */
export const NGN_BUDGET_RANGES: Record<BudgetPeriod, { min: number; max: number }[]> = {
  daily: [
    { min: 1500, max: 3000 },
    { min: 3000, max: 5000 },
    { min: 5000, max: 8000 },
    { min: 8000, max: 15000 },
  ],
  weekly: [
    { min: 10000, max: 20000 },
    { min: 20000, max: 35000 },
    { min: 35000, max: 55000 },
    { min: 55000, max: 100000 },
  ],
  monthly: [
    { min: 40000, max: 80000 },
    { min: 80000, max: 150000 },
    { min: 150000, max: 250000 },
    { min: 250000, max: 400000 },
  ],
};

export function labelFor<T extends string>(list: Option<T>[], v: T | null | undefined): string {
  return list.find((x) => x.value === v)?.label ?? '—';
}

export function stateName(code: string | null | undefined): string | null {
  return NIGERIAN_STATES.find((s) => s.code === code)?.name ?? null;
}
