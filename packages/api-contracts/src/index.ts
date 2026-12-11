/**
 * NutriQ REST API types, shared by the Expo app (and any future TypeScript client). Mirrors `contract.md` (v1).
 * Do not edit field names/shapes here without changing the contract first.
 */

export type UnitSystem = 'metric' | 'imperial';
export type Gender = 'female' | 'male' | 'other' | 'prefer_not_to_say';
export type Goal =
  | 'lose_weight'
  | 'gain_weight'
  | 'maintain_weight'
  | 'build_muscle'
  | 'improve_nutrition'
  | 'healthier_habits';
export type DietType = 'omnivore' | 'vegetarian' | 'vegan' | 'pescatarian' | 'flexitarian' | 'other';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type WorkRoutine = 'office_day' | 'remote' | 'shift_work' | 'physical_labour' | 'student' | 'not_working';
export type MealSlot = 'breakfast' | 'morning_snack' | 'lunch' | 'afternoon_snack' | 'dinner' | 'custom';
export type BudgetPeriod = 'daily' | 'weekly';
export type VerificationStatus = 'verified' | 'unverified' | 'pending_review';
export type ThemePreference = 'system' | 'light' | 'dark';

export interface User {
  id: string;
  email: string;
  email_verified: boolean;
  first_name: string;
  onboarding_completed: boolean;
  created_at: string;
}
export interface AuthTokens {
  access_token: string;
  refresh_token: string;
  access_expires_at: string;
  refresh_expires_at: string;
}
export interface AuthResponse {
  user: User;
  tokens: AuthTokens;
}

/** numbers rounded to 1 dp */
export interface Macros {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface MealSlotConfig {
  slot: MealSlot;
  label: string;
  /** HH:MM */
  time: string;
  enabled: boolean;
}

export interface Profile {
  first_name: string;
  date_of_birth: string | null;
  gender: Gender | null;
  /** ISO-3166 alpha-2 */
  country_code: string;
  height_cm: number | null;
  weight_kg: number | null;
  target_weight_kg: number | null;
  unit_system: UnitSystem;
  goal: Goal | null;
  diet_type: DietType | null;
  diet_type_other: string | null;
  activity_level: ActivityLevel | null;
  /** 0-7 */
  exercise_days_per_week: number | null;
  wake_time: string | null;
  sleep_time: string | null;
  work_routine: WorkRoutine | null;
  /** null => custom slots */
  meal_frequency: 3 | 4 | 5 | null;
  meal_slots: MealSlotConfig[];
  budget_amount: number | null;
  budget_period: BudgetPeriod | null;
  /** ISO-4217, e.g. NGN */
  currency: string;
  timezone: string;
  /** BCP-47, e.g. en-NG */
  language: string;
  theme: ThemePreference;
  hydration_target_ml: number | null;
  updated_at: string;
}

export interface Preferences {
  favourite_food_ids: string[];
  disliked_food_ids: string[];
  /** free-text lowercase tokens, e.g. "beans", "pork" */
  excluded_ingredients: string[];
  /** canonical allergen codes or free text */
  allergies: string[];
  intolerances: string[];
  preferred_cuisines: string[];
  updated_at: string;
}

export interface NutritionTargets extends Macros {
  water_ml: number;
  method: string;
  notes: string[];
}

export interface Food {
  id: string;
  name: string;
  local_names: string[];
  category: string;
  country_code: string | null;
  image_url: string | null;
  description: string;
  ingredients: string[];
  serving_size_g: number;
  serving_description: string;
  per_100g: Macros & { fiber_g: number | null };
  per_serving: Macros;
  diet_tags: DietType[];
  allergens: string[];
  price_estimate: { amount: number; currency: string; per_g: number } | null;
  source: { name: string; reference: string | null; verification_status: VerificationStatus };
}
export interface FoodCategory {
  slug: string;
  name: string;
  count: number;
}

export interface MealItem {
  id: string;
  food_id: string;
  food_name: string;
  grams: number;
  household_measure: string | null;
  macros: Macros;
  price_estimate: number | null;
  verification_status: VerificationStatus;
}
export type MealStatus = 'planned' | 'completed' | 'skipped';
export type MealReviewStatus = 'pending' | 'accepted' | 'rejected';
export interface Meal {
  id: string;
  plan_id: string;
  date: string;
  slot: MealSlot;
  custom_label: string | null;
  scheduled_time: string;
  name: string;
  description: string;
  image_url: string | null;
  instructions: string[];
  prep_minutes: number | null;
  items: MealItem[];
  totals: Macros;
  estimated_cost: number | null;
  currency: string;
  status: MealStatus;
  completed_at: string | null;
  review_status: MealReviewStatus;
  recommendation_reason: string | null;
  is_favourite: boolean;
  updated_at: string;
}
export interface PlanValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  meal_id: string | null;
  date: string | null;
}
export interface PlanValidation {
  valid: boolean;
  checked_at: string;
  issues: PlanValidationIssue[];
}
export type PlanStatus = 'draft' | 'active' | 'archived' | 'needs_revalidation';
export type PlanPeriod = 'daily' | 'weekly' | 'monthly';
export interface MealPlanSummary {
  id: string;
  title: string;
  status: PlanStatus;
  period: PlanPeriod;
  start_date: string;
  end_date: string;
  source: 'ai' | 'engine';
  created_at: string;
  activated_at: string | null;
}
export interface MealPlanDay {
  date: string;
  totals: Macros;
  meals: Meal[];
}
export interface MealPlan extends MealPlanSummary {
  targets: NutritionTargets;
  validation: PlanValidation | null;
  days: MealPlanDay[];
}

// ---- Onboarding ----
export interface OnboardingState<TData = Record<string, unknown>> {
  current_step: number;
  data: TData;
  completed: boolean;
  updated_at: string;
}
export interface OnboardingSubmission {
  profile: Omit<Profile, 'updated_at' | 'hydration_target_ml' | 'language' | 'theme'> & {
    hydration_target_ml?: number | null;
  };
  preferences: Omit<Preferences, 'updated_at'>;
}
export interface OnboardingCompleteResponse {
  user: User;
  profile: Profile;
  preferences: Preferences;
  targets: NutritionTargets;
}

export type ProfilePatch = Partial<Omit<Profile, 'updated_at'>>;
export type PreferencesInput = Omit<Preferences, 'updated_at'>;
export interface PreferencesUpdateResponse {
  preferences: Preferences;
  plans_flagged: string[];
}

export interface GeneratePlanRequest {
  period: PlanPeriod;
  start_date: string;
  notes?: string;
  use_ai?: boolean;
  confirmed: true;
}

export interface Substitute {
  food: Food;
  grams: number;
  macros: Macros;
  price_estimate: number | null;
  match_basis: 'calories' | 'protein';
  delta: Macros;
}

export interface ScheduleResponse {
  slots: MealSlotConfig[];
}
export interface ScheduleUpdateResponse {
  slots: MealSlotConfig[];
  meals_updated: number;
}

export interface ReminderSettings {
  meal_reminders_enabled: boolean;
  slot_enabled: Record<MealSlot, boolean>;
  /** 0-60 */
  lead_minutes: number;
  missed_meal_enabled: boolean;
  /** 15-180 */
  missed_meal_delay_minutes: number;
  /** 5-60 */
  snooze_minutes: number;
  quiet_hours: { enabled: boolean; start: string; end: string };
  hydration_reminders_enabled: boolean;
  /** 30-240 */
  hydration_interval_minutes: number;
  hydration_window: { start: string; end: string };
  voice: { enabled: boolean; rate: number; pitch: number; language: string };
  updated_at: string;
}
export interface DeviceRegistration {
  push_token: string;
  platform: 'ios' | 'android';
  timezone: string;
}

export interface HydrationEntry {
  id: string;
  client_id: string;
  amount_ml: number;
  logged_at: string;
}
export interface HydrationDay {
  date: string;
  target_ml: number;
  total_ml: number;
  entries: HydrationEntry[];
}
export interface HydrationHistoryPoint {
  date: string;
  total_ml: number;
  target_ml: number;
}
export interface HydrationRecommendation {
  recommended_ml: number;
  rationale: string[];
  disclaimer: string;
}

export interface WeightEntry {
  id: string;
  weight_kg: number;
  recorded_at: string;
  note: string | null;
}
export interface ProgressDay {
  date: string;
  meals_planned: number;
  meals_completed: number;
  meals_skipped: number;
  consumed: Macros;
  water_ml: number;
  water_target_ml: number;
}
export interface ProgressSummary {
  period: 'week' | 'month';
  from: string;
  to: string;
  weight: { start_kg: number | null; current_kg: number | null; target_kg: number | null; change_kg: number | null };
  adherence: { planned: number; completed: number; skipped: number; rate: number };
  hydration: { average_ml: number; days_target_met: number };
  averages: Macros;
  days: ProgressDay[];
}
export interface ProgressInsights {
  summary: string;
  observations: string[];
  disclaimer: string;
  generated_at: string;
}

export interface Dashboard {
  date: string;
  first_name: string;
  goal: Goal | null;
  targets: NutritionTargets;
  consumed: Macros;
  next_meal: Meal | null;
  meals: Meal[];
  hydration: { target_ml: number; total_ml: number };
  completion: { completed: number; total: number };
  week: { adherence_rate: number; days: { date: string; completed: number; planned: number }[] };
  active_plan: MealPlanSummary | null;
  /** The active plan, suspended because a restriction changed (needs_revalidation). */
  flagged_plan: MealPlanSummary | null;
}

export interface Conversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  last_message_preview: string | null;
}
export interface ChatMessage {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant';
  content: string;
  status: 'complete' | 'error';
  created_at: string;
  attachments: { meal_plan_id?: string; meal_ids?: string[]; food_ids?: string[] } | null;
}
export interface AssistantStatus {
  configured: boolean;
  model: string | null;
}

export type AssistantStreamEvent =
  | { event: 'user_message'; data: ChatMessage }
  | { event: 'tool'; data: { name: string; status: 'running' | 'done' } }
  | { event: 'delta'; data: { text: string } }
  | { event: 'proposal'; data: { meal_plan_id: string } }
  | { event: 'done'; data: ChatMessage }
  | { event: 'error'; data: { code: string; message: string } };

export interface Subscription {
  tier: 'free' | 'premium';
  status: 'active' | 'expired';
  renews_at: string | null;
  provider: null | 'app_store' | 'play_store';
}

export interface DataExport {
  user: User;
  profile: Profile;
  preferences: Preferences;
  meal_plans: unknown[];
  hydration_entries: unknown[];
  weight_entries: unknown[];
  conversations: unknown[];
  exported_at: string;
}

// ---- Envelopes ----
export type ApiErrorCode =
  | 'VALIDATION_FAILED'
  | 'UNAUTHENTICATED'
  | 'TOKEN_EXPIRED'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_NOT_VERIFIED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'EMAIL_TAKEN'
  | 'PLAN_NOT_READY'
  | 'PLAN_NEEDS_REVALIDATION'
  | 'RATE_LIMITED'
  | 'AI_NOT_CONFIGURED'
  | 'AI_UNAVAILABLE'
  | 'AI_OUTPUT_INVALID'
  | 'INTERNAL';

export interface ApiEnvelope<T> {
  data: T;
}
export interface Paginated<T> {
  items: T[];
  next_cursor: string | null;
}
export interface ApiErrorBody {
  error: { code: ApiErrorCode | string; message: string; details?: Record<string, string>; request_id?: string };
}
