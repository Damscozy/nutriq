/**
 * NutriQ REST API types, shared by the Expo app (and any future TypeScript client). Mirrors `contract.md` (v1).
 * Do not edit field names/shapes here without changing the contract first.
 */

export type BiologicalSex = 'female' | 'male' | 'prefer_not_to_say';
export type WeightUnit = 'kg' | 'lb';
export type HeightUnit = 'cm' | 'ft_in';
/** healthier_habits = "General healthy eating"; improve_nutrition = "Balanced nutrition" */
export type Goal =
  | 'lose_weight'
  | 'gain_weight'
  | 'maintain_weight'
  | 'build_muscle'
  | 'healthier_habits'
  | 'improve_nutrition';
export type SecondaryGoal =
  | 'meal_consistency'
  | 'more_fruit_veg'
  | 'more_protein'
  | 'hydration'
  | 'less_processed'
  | 'manage_spending'
  | 'healthier_habits';
/** Catalogue diet tags on foods. */
export type DietType = 'omnivore' | 'vegetarian' | 'vegan' | 'pescatarian' | 'flexitarian' | 'other';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type WorkRoutine = 'office_day' | 'remote' | 'shift_work' | 'physical_labour' | 'student' | 'not_working';
export type FoodCategoryPreference =
  | 'nigerian'
  | 'african'
  | 'continental'
  | 'vegetarian'
  | 'vegan'
  | 'seafood'
  | 'meat_poultry'
  | 'dairy'
  | 'fruits_vegetables'
  | 'grains_cereals';
export type RestrictionCode =
  | 'vegetarian'
  | 'vegan'
  | 'pescatarian'
  | 'halal'
  | 'gluten_free'
  | 'dairy_free'
  | 'low_sodium'
  | 'other';
export type AllergenCode = 'peanut' | 'tree_nut' | 'milk' | 'egg' | 'fish' | 'shellfish' | 'soy' | 'wheat' | 'custom';
export type AllergySeverity = 'unknown' | 'mild' | 'moderate' | 'severe';
/** unknown = never answered. An empty allergy list is NOT proof of no allergies. */
export type AllergyStatus = 'unknown' | 'none_known' | 'has_allergies';
export type MealSize = 'skip' | 'light' | 'regular' | 'heavy';
export type SnackPreference = 'none' | 'one' | 'two' | 'flexible';
export type MealSlot = 'breakfast' | 'morning_snack' | 'lunch' | 'afternoon_snack' | 'dinner' | 'custom';
export type BudgetPeriod = 'daily' | 'weekly' | 'monthly';
/** Value level: rejected values are ignored by the engine. Food level adds incomplete (core values missing). */
export type VerificationStatus = 'verified' | 'estimated' | 'unverified' | 'rejected';
export type FoodVerificationStatus = VerificationStatus | 'incomplete';
export type ThemePreference = 'system' | 'light' | 'dark';

export type AccountStatus = 'active' | 'suspended' | 'deactivated';
export interface User {
  id: string;
  email: string;
  email_verified: boolean;
  email_verified_at: string | null;
  full_name: string;
  /** derived from full_name */
  first_name: string;
  status: AccountStatus;
  /** false for Google-only accounts */
  has_password: boolean;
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
  new_user: boolean;
}
export interface PasswordPolicy {
  min_length: number;
  require_letter: boolean;
  require_number: boolean;
  require_upper: boolean;
  require_symbol: boolean;
  max_length_bytes: number;
}
export interface AuthConfig {
  password_policy: PasswordPolicy;
  google_enabled: boolean;
  terms_version: string;
  privacy_version: string;
  email_verification: boolean;
}
export interface RegisterRequest {
  full_name: string;
  email: string;
  password: string;
  confirm_password: string;
  accept_terms: boolean;
}
export interface GoogleSignInRequest {
  id_token: string;
  accept_terms?: boolean;
}
export interface ResetPasswordRequest {
  token: string;
  new_password: string;
  confirm_password: string;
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

// ---- Profile sections (PATCH /profile/{section}) ----
export interface ProfilePersonal {
  full_name: string;
  date_of_birth: string | null;
  biological_sex: BiologicalSex | null;
  /** ISO-3166 alpha-2, default NG */
  country_code: string;
  /** NG: ISO 3166-2:NG code (36 states + FC); free text elsewhere */
  region: string | null;
  /** BCP-47, e.g. en-NG */
  language: string;
  weight_unit: WeightUnit;
  height_unit: HeightUnit;
}
/** Always canonical kg / cm. */
export interface ProfileMeasurements {
  height_cm: number | null;
  weight_kg: number | null;
  target_weight_kg: number | null;
}
export interface ProfileGoals {
  goal: Goal | null;
  secondary_goals: SecondaryGoal[];
  goal_description: string | null;
}
export interface ProfileActivity {
  activity_level: ActivityLevel | null;
  exercise_days_per_week: number | null;
  work_routine: WorkRoutine | null;
}
export interface ProfileFoodPreferences {
  food_categories: FoodCategoryPreference[];
  cuisines: string[];
  food_preference_notes: string | null;
}
export interface DietaryRestriction {
  restriction: RestrictionCode;
  details: string | null;
}
export interface ProfileRestrictions {
  dietary_restrictions: DietaryRestriction[];
}
export interface Allergy {
  allergen: AllergenCode;
  custom_name: string | null;
  severity: AllergySeverity;
  notes: string | null;
}
export interface ProfileAllergies {
  allergy_status: AllergyStatus;
  allergies: Allergy[];
}
export interface MealPreferences {
  breakfast?: MealSize;
  lunch?: MealSize;
  dinner?: MealSize;
  snacks?: SnackPreference;
}
export interface ProfileMealRoutine {
  /** null => custom schedule */
  meal_frequency: 2 | 3 | 4 | 5 | null;
  meal_slots: MealSlotConfig[];
  meal_preferences: MealPreferences;
  wake_time: string | null;
  sleep_time: string | null;
  timezone: string;
}
/** An estimate; never shown as guaranteed prices. Range = budget_min_amount..budget_amount. */
export interface ProfileBudget {
  budget_period: BudgetPeriod | null;
  budget_amount: number | null;
  budget_min_amount: number | null;
  /** ISO-4217, default NGN */
  currency: string;
}
export type VolumeUnit = 'ml' | 'fl_oz';
export type DateFormat = 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD' | 'YYYY/MM/DD';
export interface ProfileSettings {
  theme: ThemePreference;
  hydration_target_ml: number | null;
  /** Display only; hydration is stored in ml. */
  volume_unit: VolumeUnit;
  /** null uses the region's date format. */
  date_format: DateFormat | null;
}
export interface Profile
  extends ProfilePersonal,
    ProfileMeasurements,
    ProfileGoals,
    ProfileActivity,
    ProfileFoodPreferences,
    ProfileRestrictions,
    ProfileAllergies,
    ProfileMealRoutine,
    ProfileBudget,
    ProfileSettings {
  first_name: string;
  onboarding_completed_at: string | null;
  updated_at: string;
}
export type ProfileSection =
  | 'personal'
  | 'measurements'
  | 'goals'
  | 'activity'
  | 'preferences'
  | 'restrictions'
  | 'allergies'
  | 'meal-routine'
  | 'budget';
export interface ProfileSectionBodies {
  personal: ProfilePersonal;
  measurements: ProfileMeasurements;
  goals: ProfileGoals;
  activity: ProfileActivity;
  preferences: ProfileFoodPreferences;
  restrictions: ProfileRestrictions;
  allergies: ProfileAllergies;
  'meal-routine': ProfileMealRoutine;
  budget: ProfileBudget;
}
export interface ProfileUpdateResponse {
  profile: Profile;
  plans_flagged: string[];
  changed_sections: string[];
}

export interface Preferences {
  favourite_food_ids: string[];
  disliked_food_ids: string[];
  /** free-text lowercase tokens, e.g. "beans", "pork" */
  excluded_ingredients: string[];
  intolerances: string[];
  updated_at: string;
}

export interface NutritionTargets extends Macros {
  water_ml: number;
  method: string;
  notes: string[];
}

export type FoodType = 'ingredient' | 'prepared_food' | 'recipe' | 'beverage';
export type NutrientBasis = 'measured' | 'label' | 'calculated' | 'estimated';
export type CatalogueAllergen = 'peanut' | 'tree_nut' | 'milk' | 'egg' | 'fish' | 'shellfish' | 'soy' | 'wheat_gluten' | 'sesame';
/** popular uses real usage only; newest is recently added */
export type FoodSort = 'name' | 'relevance' | 'popular' | 'newest' | 'energy_asc' | 'energy_desc' | 'protein_desc';
export type AllergenDataStatus = 'complete' | 'derived' | 'incomplete';
export type EligibilityStatus = 'eligible' | 'excluded' | 'requires_review' | 'insufficient_data';
export interface EligibilityReason {
  code: string;
  message: string;
  effect: 'exclude' | 'review' | 'insufficient' | 'info';
}
/** The caller's suitability result. Missing allergen data is never reported as eligible. */
export interface Eligibility {
  status: EligibilityStatus;
  reasons: EligibilityReason[];
}
export interface FoodEligibility extends Eligibility {
  food_id: string;
}

export interface Food {
  id: string;
  slug: string;
  name: string;
  /** alternative and local names, including common spellings */
  local_names: string[];
  category: string;
  category_name: string;
  /** top-level category of category */
  root_category: string;
  food_type: FoodType;
  cuisine: string | null;
  country_code: string | null;
  region: string | null;
  preparation_method: string | null;
  image_url: string | null;
  description: string;
  ingredients: string[];
  serving_size_g: number;
  serving_description: string;
  /** false when the catalogue has no energy/macro values yet; per_100g and per_serving are then null */
  has_nutrition: boolean;
  per_100g: (Macros & { fiber_g: number | null }) | null;
  per_serving: Macros | null;
  diet_tags: DietType[];
  /** own and ingredient-level allergens (contains or may_contain) */
  allergens: string[];
  /** incomplete is never treated as allergen-free */
  allergen_status: AllergenDataStatus;
  price_estimate: { amount: number; currency: string; per_g: number } | null;
  source: { name: string; reference: string | null; verification_status: FoodVerificationStatus };
  status: 'active' | 'archived';
  created_at: string;
  /** present on detail, favourites and lists requested with for_me=true */
  eligibility?: Eligibility;
  is_favourite?: boolean;
}
export interface FoodCategory {
  slug: string;
  name: string;
  parent: string | null;
  sort_order: number;
  description: string;
  image_url: string | null;
  is_active: boolean;
  /** active foods in the category and its subcategories */
  count: number;
}
export interface FoodCategoryDetail extends FoodCategory {
  path: { slug: string; name: string }[];
  subcategories: FoodCategory[];
}
export interface FavouriteFood extends Food {
  favourited_at: string;
}
export interface FavouriteFoodPage {
  items: FavouriteFood[];
  next_cursor: string | null;
  total: number;
}

export interface NutrientDefinition {
  code: string;
  name: string;
  unit: 'kcal' | 'g' | 'mg' | 'µg';
}
export interface NutrientValue extends NutrientDefinition {
  /** amount per per_quantity per_unit (normally per 100 g) */
  amount: number;
  per_quantity: number;
  per_unit: 'g' | 'ml';
  basis: NutrientBasis;
  verification_status: VerificationStatus;
  source_id: string;
  source_reference: string | null;
  reviewed_at: string | null;
}
export interface FoodServing {
  id: string;
  label: string;
  quantity: number;
  unit: string;
  grams: number;
  is_default: boolean;
  description: string | null;
  volume_ml: number | null;
  basis: 'measured' | 'label' | 'estimated';
  verification_status: VerificationStatus;
  source_id: string;
  source_reference: string | null;
}
export interface DataSource {
  id: string;
  slug: string;
  name: string;
  kind: 'composition_database' | 'research_database' | 'food_label' | 'professional_review' | 'recipe_calculation' | 'estimate';
  publisher: string | null;
  version: string | null;
  url: string | null;
  licence: string | null;
  attribution: string | null;
  access_date: string | null;
}
export interface FoodVerification {
  /** lowest status across energy and macros; incomplete when any is missing */
  status: FoodVerificationStatus;
  basis: NutrientBasis | 'mixed' | 'none';
  reviewed_at: string | null;
  summary: string;
}
export interface FoodDetail extends Food {
  preparation_method_detail: { slug: string; name: string } | null;
  nutrients: NutrientValue[];
  /** tracked nutrient codes with no value for this food */
  missing_nutrients: string[];
  servings: FoodServing[];
  allergen_details: {
    allergen: CatalogueAllergen;
    name: string;
    presence: 'contains' | 'may_contain';
    notes: string | null;
    verification_status: 'verified' | 'unverified';
    /** the ingredient the allergen comes from; null for the food's own record */
    via: string | null;
  }[];
  dietary_attributes: DietaryAttribute[];
  translations: FoodTranslation[];
  ingredient_details: {
    position: number;
    name: string;
    food_id: string | null;
    food_slug: string | null;
    food_name: string | null;
    quantity: number | null;
    unit: string | null;
    grams_per_100g: number | null;
    preparation_notes: string | null;
  }[];
  images: {
    url: string;
    alt_text: string;
    image_type: 'photo' | 'illustration' | 'thumbnail';
    source: string | null;
    attribution: string | null;
    licence: string | null;
    is_primary: boolean;
  }[];
  sources: DataSource[];
  verification: FoodVerification;
  nutrient_definitions: NutrientDefinition[];
}
/** value false: known not to apply. An attribute that is absent is unknown. */
export interface DietaryAttribute {
  code: string;
  name: string;
  value: boolean;
  basis: 'derived' | 'reviewed' | 'label';
  verification_status: 'verified' | 'unverified';
}
export interface FoodTranslation {
  language_code: string;
  region: string | null;
  display_name: string;
  alternative_names: string[];
  notes: string | null;
}
export interface UnitConversion {
  unit: string;
  grams_per_unit: number;
  /** mass: universal; serving: the food's own record; density: derived from one of its volume records */
  basis: 'mass' | 'serving' | 'density';
  note: string;
}
export interface FoodServings {
  food_id: string;
  servings: FoodServing[];
  conversions: UnitConversion[];
}
export interface RecentFoodSearch {
  query: string;
  searched_at: string;
}
export interface PopularFood extends Food {
  /** distinct users who ate or accepted it in the last 90 days */
  users: number;
}

/** Give either unit (with quantity) or serving_id (quantity = number of servings). */
export interface CalculationItem {
  food_id: string;
  quantity: number;
  unit?: string;
  serving_id?: string;
}
export interface NutrientAmount {
  code: string;
  name: string;
  unit: string;
  amount: number;
  basis?: NutrientBasis;
  verification_status?: VerificationStatus;
  /** on totals: false when some items lack this nutrient (the total is partial) */
  complete?: boolean;
  missing_items?: number;
}
export interface CalculationWarning {
  code:
    | 'ASSUMED_SERVING'
    | 'NO_NUTRITION_DATA'
    | 'PARTIAL_TOTAL'
    | 'NUTRIENT_UNAVAILABLE'
    | 'ESTIMATED_VALUES'
    | 'UNVERIFIED_VALUES'
    | 'RAW_WEIGHT_BASIS';
  message: string;
  food_id?: string;
  nutrient?: string;
}
export interface CalculationResult {
  items: {
    food_id: string;
    name: string;
    quantity: number;
    unit: string;
    serving_id: string | null;
    grams: number;
    conversion: string;
    nutrients: NutrientAmount[];
    missing_nutrients: string[];
    all_values_verified: boolean;
    source_ids: string[];
  }[];
  totals: NutrientAmount[];
  total_grams: number;
  complete: boolean;
  all_values_verified: boolean;
  warnings: CalculationWarning[];
  /** describes how totals were computed */
  calculation_method: string;
  sources: DataSource[];
}
export interface RecipeCalculationInput {
  items: CalculationItem[];
  /** servings the batch yields */
  servings: number;
  /** give at most one of cooked_weight_g and yield_factor (cooked weight / raw weight) */
  cooked_weight_g?: number;
  yield_factor?: number;
  scale_to_servings?: number;
}
export interface RecipeCalculationResult {
  batch: Omit<CalculationResult, 'sources'>;
  servings: number;
  per_serving: NutrientAmount[];
  per_100g: NutrientAmount[];
  per_100g_basis: 'cooked_weight' | 'yield_factor' | 'raw_ingredient_weight';
  finished_weight_g: number;
  calculation_method: string;
  scaled?: {
    servings: number;
    factor: number;
    items: { index: number; food_id: string; quantity: number; unit: string; serving_id: string | null; grams: number }[];
    totals: NutrientAmount[];
  };
  warnings: CalculationWarning[];
  sources: DataSource[];
}

export interface MealItem {
  id: string;
  food_id: string;
  food_name: string;
  grams: number;
  household_measure: string | null;
  macros: Macros;
  price_estimate: number | null;
  verification_status: FoodVerificationStatus;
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
  completed_steps: number[];
  completed: boolean;
  /** client draft of unsaved answers */
  data: TData;
  profile: Profile;
  updated_at: string;
}
/** Body of PUT /onboarding/step/{n}. Step 6 combines restrictions and allergies; step 9 is {}. */
export interface OnboardingStepBodies {
  1: Partial<ProfilePersonal>;
  2: Partial<ProfileMeasurements>;
  3: Partial<ProfileGoals>;
  4: Partial<ProfileActivity>;
  5: Partial<ProfileFoodPreferences>;
  6: ProfileRestrictions & ProfileAllergies;
  7: Partial<ProfileMealRoutine>;
  8: Partial<ProfileBudget>;
  9: Record<string, never>;
}
export interface OnboardingCompleteResponse {
  user: User;
  profile: Profile;
  targets: NutritionTargets;
}

export type ProfilePatch = Partial<ProfileSettings>;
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

/** @deprecated Legacy GET /subscription body; use SubscriptionStatus. */
export interface Subscription {
  tier: SubscriptionTier;
  status: SubscriptionStatusCode;
  renews_at: string | null;
  provider: SubscriptionStore | null;
}

// ---- Subscriptions (Phase 12, RevenueCat) ----
export type SubscriptionTier = 'free' | 'plus' | 'premium';
export type SubscriptionStatusCode =
  | 'active'
  | 'trialing'
  | 'cancelled'
  | 'grace_period'
  | 'billing_issue'
  | 'expired'
  | 'revoked';
export type SubscriptionStore = 'app_store' | 'play_store' | 'stripe' | 'promotional' | 'other';
export type BillingInterval = 'none' | 'week' | 'month' | 'quarter' | 'year';
export type EntitlementCode = 'ai_chat' | 'advanced_meal_plans' | 'nutrition_insights' | 'advanced_progress_reports';

/** Whether this server can verify purchases. When purchases_enabled is false the app must not sell. */
export interface SubscriptionBilling {
  provider: 'revenuecat';
  purchases_enabled: boolean;
  sync_enabled: boolean;
}

export interface SubscriptionStatus {
  tier: SubscriptionTier;
  tier_name: string;
  status: SubscriptionStatusCode;
  /** Computed by the server at request time; an ended period never grants access. */
  has_premium_access: boolean;
  plan_code: string | null;
  billing_interval: BillingInterval | null;
  product_id: string | null;
  store: SubscriptionStore | null;
  period_type: string | null;
  is_trial: boolean;
  will_renew: boolean;
  started_at: string | null;
  expires_at: string | null;
  grace_period_expires_at: string | null;
  cancelled_at: string | null;
  billing_issue_at: string | null;
  refunded_at: string | null;
  environment: 'sandbox' | 'production' | null;
  management_url: string | null;
  last_synced_at: string | null;
  entitlements: { code: EntitlementCode | string; name: string; daily_limit: number | null }[];
  usage: Partial<Record<EntitlementCode, { used: number; limit: number | null; window: string }>>;
  billing: SubscriptionBilling;
}

export interface PlanFeature {
  code: EntitlementCode | string;
  name: string;
  description: string;
  daily_limit: number | null;
}

/** A sellable plan. Deliberately priceless: prices come from the store. */
export interface SubscriptionPlan {
  code: string;
  tier: SubscriptionTier;
  tier_name: string;
  tier_rank: number;
  name: string;
  billing_interval: BillingInterval;
  ios_product_id: string | null;
  /** `subscription_id:base_plan_id` */
  android_product_id: string | null;
  package_id: string | null;
  recommended: boolean;
  is_current: boolean;
  features: PlanFeature[];
}

export interface SubscriptionOfferings {
  plans: SubscriptionPlan[];
  current_plan_code: string;
  current_tier: SubscriptionTier;
  billing: SubscriptionBilling;
}

export interface SubscriptionEntitlements {
  tier: SubscriptionTier;
  entitlements: (PlanFeature & { granted: boolean; minimum_tier: SubscriptionTier | '' })[];
}

export interface SubscriptionHistoryItem {
  id: string;
  event_type: string;
  source: 'webhook' | 'sync' | 'restore' | 'system';
  previous_tier: SubscriptionTier | null;
  new_tier: SubscriptionTier;
  previous_status: SubscriptionStatusCode | null;
  new_status: SubscriptionStatusCode;
  plan_code: string | null;
  effective_at: string;
  created_at: string;
}

export interface SubscriptionSyncResult {
  status: SubscriptionStatus;
  changed: boolean;
  restored: boolean;
}

export interface DataExport {
  user: User;
  profile: Profile;
  preferences: Preferences;
  meal_plans: unknown[];
  hydration_entries: unknown[];
  body_measurements: unknown[];
  consents: unknown[];
  message_preferences: Omit<MessagePreferences, 'asked'> | null;
  profile_changes: unknown[];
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
  | 'ACCOUNT_DISABLED'
  | 'PASSWORD_CHANGE_REQUIRED'
  | 'TEMP_PASSWORD_EXPIRED'
  | 'NOT_CONFIGURED'
  | 'SERVICE_UNAVAILABLE'
  | 'PLAN_NOT_READY'
  | 'PLAN_NEEDS_REVALIDATION'
  | 'RATE_LIMITED'
  | 'AI_NOT_CONFIGURED'
  | 'AI_UNAVAILABLE'
  | 'AI_OUTPUT_INVALID'
  | 'NOT_IMPLEMENTED'
  | 'PREMIUM_REQUIRED'
  | 'AI_LIMIT_REACHED'
  | 'INTERNAL';

export interface ApiEnvelope<T> {
  data: T;
}
export interface Paginated<T> {
  items: T[];
  next_cursor: string | null;
  /** total matches, where the endpoint reports it (food search) */
  total?: number;
}
export interface ApiErrorBody {
  error: { code: ApiErrorCode | string; message: string; details?: Record<string, string>; request_id?: string };
}

// ---- Regions (Phase 11) ----
export type RegionStatus = 'active' | 'beta' | 'disabled';
export type FoodCoverage = 'curated' | 'partial' | 'none';
export type MeasurementSystem = 'metric' | 'imperial';
export interface Currency {
  code: string;
  name: string;
  symbol: string;
  /** ISO 4217 exponent: money is stored as integer minor units. */
  minor_unit: number;
  enabled: boolean;
}
export interface Region {
  country_code: string;
  name: string;
  default_currency: string;
  default_language: string;
  supported_languages: string[];
  default_timezone: string;
  measurement_system: MeasurementSystem;
  date_format: DateFormat;
  /** 0 = Sunday */
  first_day_of_week: number;
  status: RegionStatus;
  food_coverage: FoodCoverage;
  sort_order: number;
  updated_at: string;
}
export interface RegionCatalogue {
  regions: Region[];
  currencies: Currency[];
}

// ---- Feature flags and experiments (Phase 11) ----
export type ExperimentStatus = 'draft' | 'running' | 'paused' | 'completed' | 'rolled_back';
export interface ExperimentAssignment {
  /** 'control' when the user is not enrolled, or the experiment was rolled back. */
  variant: string;
  enrolled: boolean;
  status: ExperimentStatus;
}
/** GET /flags: evaluated on the server for the signed-in user. */
export interface FlagEvaluation {
  flags: Record<string, boolean>;
  experiments: Record<string, ExperimentAssignment>;
}
export interface ExperimentConversionInput {
  metric: string;
  value?: number;
  idempotency_key: string;
}
export interface RecordedResult {
  recorded: boolean;
}

// ---- Product analytics (Phase 11) ----
export interface AnalyticsEventInput {
  /** Client-generated UUID; the server ignores duplicates. */
  id: string;
  name: string;
  occurred_at: string;
  /** Allow-listed keys only; string values must be short identifiers (no spaces). */
  properties: Record<string, string | number | boolean>;
  platform: 'ios' | 'android' | 'web';
  app_version?: string;
}
export interface AnalyticsIngestResult {
  accepted: number;
  duplicates: number;
  rejected: { index: number; reason: string }[];
  /** True when the user turned analytics off: nothing was stored. */
  opted_out: boolean;
}
export interface AnalyticsConsent {
  enabled: boolean;
}

// ---- News from NutriQ: what a person agreed to receive ----

export interface MessagePreferences {
  news_push: boolean;
  news_email: boolean;
  /** False until the person has answered once. */
  asked: boolean;
}

// ---- Feedback and food corrections (Phase 11) ----
export type FeedbackKind = 'rating' | 'comment' | 'issue' | 'feature_request' | 'food_correction';
export type FeedbackArea =
  | 'general' | 'onboarding' | 'meal_plans' | 'foods' | 'tracking' | 'hydration' | 'progress' | 'assistant'
  | 'subscriptions' | 'notifications' | 'account';
export type FoodCorrectionField =
  | 'name' | 'nutrition' | 'serving_size' | 'allergens' | 'ingredients' | 'category' | 'price' | 'image' | 'other';
export type FeedbackStatus = 'new' | 'in_review' | 'resolved' | 'dismissed';
export interface FoodCorrection {
  field: FoodCorrectionField;
  suggested_value: string;
  source?: string | null;
}
export interface FeedbackInput {
  kind: FeedbackKind;
  rating?: number;
  area?: FeedbackArea;
  message?: string;
  food_id?: string;
  correction?: FoodCorrection;
  platform?: 'ios' | 'android' | 'web';
  app_version?: string;
  screen?: string;
}
export interface FeedbackAttachment {
  id: string;
  content_type: 'image/png' | 'image/jpeg';
  size_bytes: number;
  width: number;
  height: number;
  created_at: string;
}
export interface FeedbackItem {
  id: string;
  kind: FeedbackKind;
  rating: number | null;
  area: FeedbackArea;
  message: string;
  food_id: string | null;
  correction: FoodCorrection | null;
  platform: string | null;
  app_version: string | null;
  screen: string | null;
  status: FeedbackStatus;
  /** Written by the NutriQ team when they resolve or dismiss it. */
  resolution_note: string | null;
  resolved_at: string | null;
  created_at: string;
  attachments?: FeedbackAttachment[];
}

// ---- Recommendations (Phase 11) ----
export type MealSlotName = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type RecommendationSignal =
  | 'like' | 'dislike' | 'not_interested' | 'too_expensive' | 'too_difficult' | 'incorrect_portion'
  | 'unavailable_locally' | 'eaten_recently' | 'preferred_alternative';
export interface RecommendationReason {
  code: string;
  text: string;
  /** Points this reason added (negative = lowered). Reasons always add up to the score. */
  weight: number;
}
export interface FoodSuggestion {
  food_id: string;
  name: string;
  category: string;
  cuisine: string | null;
  image_url: string | null;
  serving_description: string;
  verification_status: string;
  score: number;
  reasons: RecommendationReason[];
}
export interface FoodSuggestions {
  slot: MealSlotName | '';
  suggestions: FoodSuggestion[];
  /** How many foods were left out: safety (allergies, diet, incomplete data), disliked, recent feedback. */
  filtered: { safety: number; disliked: number; feedback: number };
}
export interface RecommendationFeedbackInput {
  food_id: string;
  signal: RecommendationSignal;
  alternative_food_id?: string;
  slot?: MealSlotName;
}
export interface InferredPreference {
  dimension: 'category' | 'cuisine';
  key: string;
  label: string;
  score: number;
  direction: 'likes' | 'dislikes';
  evidence_count: number;
  status: 'inferred' | 'confirmed' | 'rejected';
  updated_at: string;
}

// ---- Households (Phase 11) ----
export type HouseholdRole = 'owner' | 'adult' | 'member';
export interface HouseholdAllergy {
  allergen: string;
  custom_name: string | null;
  severity: 'unknown' | 'mild' | 'moderate' | 'severe';
}
/** Present only for the caller and for members who turned on share_food_safety. */
export interface HouseholdFoodSafety {
  allergy_status: string;
  allergies: HouseholdAllergy[];
  dietary_restrictions: string[];
}
export interface HouseholdMember {
  user_id: string;
  display_name: string;
  role: HouseholdRole;
  is_you: boolean;
  share_food_safety: boolean;
  food_safety: HouseholdFoodSafety | null;
  joined_at: string;
}
export interface Household {
  id: string;
  name: string;
  your_role: HouseholdRole;
  members: HouseholdMember[];
  created_at: string;
}
export interface HouseholdInvite {
  id: string;
  role: 'adult' | 'member';
  expires_at: string;
  created_at: string;
  /** Only in the response that creates the invite. */
  code?: string;
}
export interface HouseholdMemberCheck {
  user_id: string;
  display_name: string;
  is_you: boolean;
  shared: boolean;
  status: EligibilityStatus | 'not_shared';
  reasons: EligibilityReason[];
}
export interface HouseholdFoodCheck {
  food_id: string;
  food_name: string;
  members: HouseholdMemberCheck[];
  conflict: boolean;
  not_shared: number;
}
