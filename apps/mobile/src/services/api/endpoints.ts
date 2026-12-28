/**
 * Typed endpoint functions — one per contract route (packages/api-contracts/contract.md). Feature hooks call these.
 * Paths are relative to EXPO_PUBLIC_API_URL (which includes /api/v1).
 */
import { API_LONG_TIMEOUT_MS } from '@/config/env';
import type {
  Household,
  HouseholdFoodCheck,
  HouseholdInvite,
  HouseholdRole,
  FoodSuggestions,
  InferredPreference,
  RecommendationFeedbackInput,
  FeedbackInput,
  FeedbackItem,
  AnalyticsConsent,
  AnalyticsEventInput,
  AnalyticsIngestResult,
  ExperimentConversionInput,
  FlagEvaluation,
  RecordedResult,
  RegionCatalogue,
  FavouriteFoodPage,
  FoodCategoryDetail,
  FoodEligibility,
  AssistantStatus,
  AuthConfig,
  AuthResponse,
  AuthTokens,
  ChatMessage,
  Conversation,
  Dashboard,
  DataExport,
  DeviceRegistration,
  CalculationItem,
  CalculationResult,
  Food,
  FoodCategory,
  FoodDetail,
  FoodServings,
  PopularFood,
  RecentFoodSearch,
  RecipeCalculationInput,
  RecipeCalculationResult,
  GeneratePlanRequest,
  HydrationDay,
  HydrationEntry,
  HydrationHistoryPoint,
  HydrationRecommendation,
  MessagePreferences,
  Meal,
  MealPlan,
  MealPlanSummary,
  MealSlotConfig,
  NutritionTargets,
  OnboardingCompleteResponse,
  OnboardingState,
  OnboardingStepBodies,
  Paginated,
  PlanStatus,
  PlanValidation,
  Preferences,
  PreferencesInput,
  PreferencesUpdateResponse,
  Profile,
  ProfilePatch,
  ProfileSection,
  ProfileSectionBodies,
  ProfileUpdateResponse,
  ProgressInsights,
  ProgressSummary,
  RegisterRequest,
  ReminderSettings,
  ResetPasswordRequest,
  ScheduleResponse,
  ScheduleUpdateResponse,
  Subscription,
  SubscriptionEntitlements,
  SubscriptionHistoryItem,
  SubscriptionOfferings,
  SubscriptionStatus,
  SubscriptionSyncResult,
  FoodQuery,
  Substitute,
  User,
  WeightEntry,
} from '@/types/api';
import { api } from './instance';

type Opts = { signal?: AbortSignal };

export const authApi = {
  config: (o?: Opts) => api.get<AuthConfig>('/auth/config', { ...o, auth: false }),
  register: (body: RegisterRequest) => api.post<AuthResponse>('/auth/register', body, { auth: false, retries: 0 }),
  login: (body: { email: string; password: string; device?: string }) =>
    api.post<AuthResponse>('/auth/login', body, { auth: false, retries: 0 }),
  /** The ID token is verified by the backend (issuer, audience, signature, expiry); the app never trusts it itself. */
  google: (body: { id_token: string; accept_terms?: boolean; device?: string }) =>
    api.post<AuthResponse>('/auth/google', body, { auth: false, retries: 0 }),
  refresh: (refresh_token: string) => api.post<AuthTokens>('/auth/refresh', { refresh_token }, { auth: false }),
  logout: (refresh_token: string) => api.post<void>('/auth/logout', { refresh_token }, { retries: 0 }),
  logoutAll: () => api.post<void>('/auth/logout-all', undefined, { retries: 0 }),
  /** Signs out every device and returns a new session for this one. */
  changePassword: (body: { current_password: string; new_password: string; confirm_password: string }) =>
    api.post<AuthTokens>('/auth/change-password', body, { retries: 0 }),
  verifyEmail: (code: string) => api.post<User>('/auth/verify-email', { code }),
  resendVerification: () => api.post<void>('/auth/resend-verification'),
  forgotPassword: (email: string) => api.post<void>('/auth/forgot-password', { email }, { auth: false }),
  resetPassword: (body: ResetPasswordRequest) => api.post<void>('/auth/reset-password', body, { auth: false, retries: 0 }),
};

export const accountApi = {
  me: (o?: Opts) => api.get<User>('/me', o),
  /** Password accounts confirm with their password; Google-only accounts type DELETE. */
  deleteAccount: (body: { password?: string; confirm?: string }) => api.delete<void>('/me', body),
  /** Signs out everywhere; signing in again brings the account back. */
  pause: () => api.post<void>('/me/pause', undefined, { retries: 0 }),
  exportData: () => api.get<DataExport>('/me/export', { timeoutMs: API_LONG_TIMEOUT_MS }),
};

export const onboardingApi = {
  get: <T = Record<string, unknown>>(o?: Opts) => api.get<OnboardingState<T>>('/onboarding', o),
  /** Resume point plus an optional draft of answers that have not been saved as a step yet. */
  progress: <T = Record<string, unknown>>(current_step: number, data: T) =>
    api.put<OnboardingState<T>>('/onboarding/progress', { current_step, data }),
  saveStep: <N extends keyof OnboardingStepBodies>(step: N, body: OnboardingStepBodies[N]) =>
    api.put<OnboardingState>(`/onboarding/step/${encodeURIComponent(step)}`, body),
  complete: () => api.post<OnboardingCompleteResponse>('/onboarding/complete'),
};

export const profileApi = {
  get: (o?: Opts) => api.get<Profile>('/profile', o),
  /** App settings only (theme, water target). */
  patch: (patch: ProfilePatch) => api.patch<ProfileUpdateResponse>('/profile', patch),
  /** Replaces one section; returns the whole profile (and flags plans when restrictions or allergies change). */
  updateSection: <S extends ProfileSection>(section: S, body: Partial<ProfileSectionBodies[S]>) =>
    api.patch<ProfileUpdateResponse>(`/profile/${encodeURIComponent(section)}`, body),
  getPreferences: (o?: Opts) => api.get<Preferences>('/preferences', o),
  putPreferences: (prefs: PreferencesInput) => api.put<PreferencesUpdateResponse>('/preferences', prefs),
  targets: (o?: Opts) => api.get<NutritionTargets>('/nutrition/targets', o),
};

function foodQuery(query: FoodQuery) {
  return {
    ...query,
    cursor: query.cursor ?? undefined,
    has_nutrition: query.has_nutrition ? 'true' : undefined,
    for_me: query.for_me ? 'true' : undefined,
    exclude_allergens: query.exclude_allergens?.length ? query.exclude_allergens.join(',') : undefined,
    ids: query.ids?.length ? query.ids.join(',') : undefined,
  };
}

export const foodsApi = {
  list: (query: FoodQuery, o?: Opts) => api.get<Paginated<Food>>('/foods', { ...o, query: foodQuery(query) }),
  /** Ranked search; the first page is saved to the user's recent searches. */
  search: (query: FoodQuery & { q: string }, o?: Opts) => api.get<Paginated<Food>>('/foods/search', { ...o, query: foodQuery(query) }),
  recentSearches: (o?: Opts) => api.get<RecentFoodSearch[]>('/foods/search/recent', o),
  clearRecentSearches: () => api.delete<void>('/foods/search/recent'),
  popular: (o?: Opts) => api.get<PopularFood[]>('/foods/popular', o),
  categories: (o?: Opts) => api.get<FoodCategory[]>('/foods/categories', o),
  category: (slug: string, o?: Opts) => api.get<FoodCategoryDetail>(`/foods/categories/${encodeURIComponent(slug)}`, o),
  get: (id: string, o?: Opts) => api.get<FoodDetail>(`/foods/${encodeURIComponent(id)}`, o),
  servings: (id: string, o?: Opts) => api.get<FoodServings>(`/foods/${encodeURIComponent(id)}/servings`, o),
  eligibility: (id: string, o?: Opts) => api.get<FoodEligibility>(`/foods/${encodeURIComponent(id)}/eligibility`, o),
  calculate: (items: CalculationItem[]) => api.post<CalculationResult>('/nutrition/calculate', { items }),
  calculateRecipe: (body: RecipeCalculationInput) => api.post<RecipeCalculationResult>('/nutrition/calculate-recipe', body),
  favourites: (query: { limit?: number; cursor?: string | null }, o?: Opts) =>
    api.get<FavouriteFoodPage>('/users/me/favourites/foods', { ...o, query: { limit: query.limit, cursor: query.cursor ?? undefined } }),
  addFavourite: (foodId: string) => api.post<{ food_id: string; is_favourite: true }>(`/users/me/favourites/foods/${encodeURIComponent(foodId)}`),
  removeFavourite: (foodId: string) => api.delete<void>(`/users/me/favourites/foods/${encodeURIComponent(foodId)}`),
};

export const mealPlansApi = {
  list: (status?: PlanStatus, o?: Opts) => api.get<MealPlanSummary[]>('/meal-plans', { ...o, query: { status } }),
  active: (o?: Opts) => api.get<MealPlan>('/meal-plans/active', o),
  get: (id: string, o?: Opts) => api.get<MealPlan>(`/meal-plans/${encodeURIComponent(id)}`, o),
  generate: (body: GeneratePlanRequest) =>
    api.post<MealPlan>('/meal-plans/generate', body, { timeoutMs: API_LONG_TIMEOUT_MS }),
  review: (planId: string, mealId: string, decision: 'accept' | 'reject') =>
    api.post<Meal>(`/meal-plans/${encodeURIComponent(planId)}/meals/${encodeURIComponent(mealId)}/review`, { decision }),
  replaceMeal: (planId: string, mealId: string, body: { reason?: string; use_ai?: boolean }) =>
    api.post<Meal>(`/meal-plans/${encodeURIComponent(planId)}/meals/${encodeURIComponent(mealId)}/replace`, body, { timeoutMs: API_LONG_TIMEOUT_MS }),
  validate: (planId: string) => api.post<PlanValidation>(`/meal-plans/${encodeURIComponent(planId)}/validate`),
  activate: (planId: string) => api.post<MealPlan>(`/meal-plans/${encodeURIComponent(planId)}/activate`),
  revalidate: (planId: string) => api.post<MealPlan>(`/meal-plans/${encodeURIComponent(planId)}/revalidate`),
  remove: (planId: string) => api.delete<void>(`/meal-plans/${encodeURIComponent(planId)}`),
};

export interface MealActionBody {
  client_id: string;
  occurred_at: string;
}

export const mealsApi = {
  range: (from: string, to: string, o?: Opts) => api.get<Meal[]>('/meals', { ...o, query: { from, to } }),
  get: (id: string, o?: Opts) => api.get<Meal>(`/meals/${encodeURIComponent(id)}`, o),
  patch: (id: string, body: { scheduled_time?: string; is_favourite?: boolean }) => api.patch<Meal>(`/meals/${encodeURIComponent(id)}`, body),
  complete: (id: string, body: MealActionBody) => api.post<Meal>(`/meals/${encodeURIComponent(id)}/complete`, body),
  skip: (id: string, body: MealActionBody) => api.post<Meal>(`/meals/${encodeURIComponent(id)}/skip`, body),
  reset: (id: string, body: MealActionBody) => api.post<Meal>(`/meals/${encodeURIComponent(id)}/reset`, body),
  substitutes: (id: string, itemId: string, limit = 8, o?: Opts) =>
    api.get<Substitute[]>(`/meals/${encodeURIComponent(id)}/items/${encodeURIComponent(itemId)}/substitutes`, { ...o, query: { limit } }),
  substitute: (id: string, itemId: string, food_id: string) =>
    api.post<Meal>(`/meals/${encodeURIComponent(id)}/items/${encodeURIComponent(itemId)}/substitute`, { food_id }),
  favourites: (o?: Opts) => api.get<Meal[]>('/meals/favourites', o),
};

export const scheduleApi = {
  get: (o?: Opts) => api.get<ScheduleResponse>('/schedule', o),
  put: (slots: MealSlotConfig[]) => api.put<ScheduleUpdateResponse>('/schedule', { slots }),
};

export const remindersApi = {
  getSettings: (o?: Opts) => api.get<ReminderSettings>('/reminders/settings', o),
  putSettings: (s: Omit<ReminderSettings, 'updated_at'> & { updated_at?: string }) =>
    api.put<ReminderSettings>('/reminders/settings', s),
  registerDevice: (body: DeviceRegistration) => api.post<void>('/devices', body),
  unregisterDevice: (pushToken: string) => api.delete<void>(`/devices/${encodeURIComponent(pushToken)}`),
};

export const hydrationApi = {
  day: (date: string, o?: Opts) => api.get<HydrationDay>('/hydration/day', { ...o, query: { date } }),
  addEntry: (body: { client_id: string; amount_ml: number; logged_at: string }) =>
    api.post<HydrationEntry>('/hydration/entries', body),
  deleteEntry: (id: string) => api.delete<void>(`/hydration/entries/${encodeURIComponent(id)}`),
  history: (from: string, to: string, o?: Opts) =>
    api.get<HydrationHistoryPoint[]>('/hydration/history', { ...o, query: { from, to } }),
  recommendation: (o?: Opts) => api.get<HydrationRecommendation>('/hydration/recommendation', o),
  setTarget: (target_ml: number) => api.put<{ target_ml: number }>('/hydration/target', { target_ml }),
};

export const progressApi = {
  addWeight: (body: { client_id: string; weight_kg: number; recorded_at: string; note?: string }) =>
    api.post<WeightEntry>('/progress/weights', body),
  weights: (from: string, to: string, o?: Opts) =>
    api.get<WeightEntry[]>('/progress/weights', { ...o, query: { from, to } }),
  deleteWeight: (id: string) => api.delete<void>(`/progress/weights/${encodeURIComponent(id)}`),
  summary: (period: 'week' | 'month', end: string, o?: Opts) =>
    api.get<ProgressSummary>('/progress/summary', { ...o, query: { period, end } }),
  insights: (period: 'week' | 'month') =>
    api.post<ProgressInsights>('/progress/insights', { period }, { timeoutMs: API_LONG_TIMEOUT_MS }),
};

export const dashboardApi = {
  get: (date: string, o?: Opts) => api.get<Dashboard>('/dashboard', { ...o, query: { date } }),
};

export const assistantApi = {
  status: (o?: Opts) => api.get<AssistantStatus>('/assistant/status', o),
  suggestions: (o?: Opts) => api.get<string[]>('/assistant/suggestions', o),
  conversations: (o?: Opts) => api.get<Conversation[]>('/assistant/conversations', o),
  createConversation: (title?: string) => api.post<Conversation>('/assistant/conversations', title ? { title } : {}),
  deleteConversation: (id: string) => api.delete<void>(`/assistant/conversations/${encodeURIComponent(id)}`),
  /** Non-streaming send; also the fallback when streaming is unavailable (same client_id = idempotent). */
  send: (id: string, body: { client_id: string; content: string }) =>
    api.post<{ user_message: ChatMessage; assistant_message: ChatMessage }>(`/assistant/conversations/${encodeURIComponent(id)}/messages`, body, {
      timeoutMs: API_LONG_TIMEOUT_MS,
    }),
  messages: (id: string, params: { before?: string; limit?: number } = {}, o?: Opts) =>
    api.get<ChatMessage[]>(`/assistant/conversations/${encodeURIComponent(id)}/messages`, { ...o, query: { limit: 50, ...params } }),
};

export const subscriptionApi = {
  /** @deprecated Legacy summary; use status(). */
  get: (o?: Opts) => api.get<Subscription>('/subscription', o),
  status: (o?: Opts) => api.get<SubscriptionStatus>('/subscriptions/status', o),
  offerings: (o?: Opts) => api.get<SubscriptionOfferings>('/subscriptions/offerings', o),
  entitlements: (o?: Opts) => api.get<SubscriptionEntitlements>('/subscriptions/entitlements', o),
  history: (params: { before?: string; limit?: number } = {}, o?: Opts) =>
    api.get<{ items: SubscriptionHistoryItem[]; next_before: string | null }>('/subscriptions/history', { ...o, query: params }),
  /** The server reads the caller's state from RevenueCat; the app sends nothing about the purchase. */
  sync: (o?: Opts) => api.post<SubscriptionSyncResult>('/subscriptions/sync', undefined, { ...o, retries: 0 }),
  restore: (o?: Opts) => api.post<SubscriptionSyncResult>('/subscriptions/restore', undefined, { ...o, retries: 0 }),
};

export const regionsApi = {
  /** Selectable regions and enabled currencies with their regional defaults. */
  list: (o?: Opts) => api.get<RegionCatalogue>('/regions', o),
};

export const experimentsApi = {
  /** Flags and experiment variants, decided by the server for the signed-in user. */
  evaluate: (o?: Opts) => api.get<FlagEvaluation>('/flags', o),
  exposure: (key: string) => api.post<RecordedResult>(`/experiments/${encodeURIComponent(key)}/exposures`, undefined),
  conversion: (key: string, body: ExperimentConversionInput) =>
    api.post<RecordedResult>(`/experiments/${encodeURIComponent(key)}/conversions`, body),
};

export const analyticsApi = {
  send: (events: AnalyticsEventInput[]) => api.post<AnalyticsIngestResult>('/analytics/events', { events }, { retries: 0 }),
  consent: (o?: Opts) => api.get<AnalyticsConsent>('/analytics/consent', o),
  setConsent: (enabled: boolean) => api.put<AnalyticsConsent>('/analytics/consent', { enabled }),
};

export const messagesApi = {
  preferences: (o?: Opts) => api.get<MessagePreferences>('/me/message-preferences', o),
  setPreferences: (body: Omit<MessagePreferences, 'asked'>) => api.put<MessagePreferences>('/me/message-preferences', body),
};

export const feedbackApi = {
  submit: (body: FeedbackInput) => api.post<FeedbackItem>('/feedback', body, { retries: 0 }),
  list: (o?: Opts) => api.get<{ items: FeedbackItem[] }>('/feedback', o),
};

export const recommendationsApi = {
  foods: (slot: string, o?: Opts) => api.get<FoodSuggestions>('/recommendations/foods', { ...o, query: { slot, limit: 20 } }),
  feedback: (body: RecommendationFeedbackInput) => api.post<{ id: string }>('/recommendations/feedback', body, { retries: 0 }),
  preferences: (o?: Opts) => api.get<{ items: InferredPreference[] }>('/recommendations/preferences', o),
  setPreference: (body: Pick<InferredPreference, 'dimension' | 'key' | 'status'>) =>
    api.patch<{ items: InferredPreference[] }>('/recommendations/preferences', body),
  reset: () => api.delete<void>('/recommendations/preferences', undefined, { query: { include_feedback: 'true' } }),
};

export const householdApi = {
  get: (o?: Opts) => api.get<Household>('/households/me', o),
  create: (name: string) => api.post<Household>('/households', { name }, { retries: 0 }),
  join: (code: string) => api.post<Household>('/households/join', { code }, { retries: 0 }),
  rename: (name: string) => api.patch<Household>('/households/me', { name }),
  updateMe: (body: { display_name?: string; share_food_safety?: boolean }) => api.patch<Household>('/households/me/membership', body),
  leave: () => api.delete<void>('/households/me/membership'),
  remove: () => api.delete<void>('/households/me'),
  invites: (o?: Opts) => api.get<{ items: HouseholdInvite[] }>('/households/me/invites', o),
  invite: (role: 'adult' | 'member') => api.post<HouseholdInvite>('/households/me/invites', { role }, { retries: 0 }),
  revokeInvite: (id: string) => api.delete<void>(`/households/me/invites/${encodeURIComponent(id)}`),
  setRole: (userId: string, role: HouseholdRole) => api.patch<Household>(`/households/me/members/${encodeURIComponent(userId)}`, { role }),
  removeMember: (userId: string) => api.delete<void>(`/households/me/members/${encodeURIComponent(userId)}`),
  checkFood: (foodId: string, o?: Opts) => api.get<HouseholdFoodCheck>(`/households/me/foods/${encodeURIComponent(foodId)}/check`, o),
};
