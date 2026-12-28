import type { FoodSuggestions, InferredPreference, MealSlotName, RecommendationFeedbackInput } from '@/types/api';

export type PreferenceAnswer = Pick<InferredPreference, 'dimension' | 'key' | 'status'>;

export interface RecommendationRepository {
  foods(slot: MealSlotName, signal?: AbortSignal): Promise<FoodSuggestions>;
  react(input: RecommendationFeedbackInput): Promise<void>;
  learned(signal?: AbortSignal): Promise<InferredPreference[]>;
  answer(answer: PreferenceAnswer): Promise<InferredPreference[]>;
  /** Forgets learned preferences and reactions. What the person told us in their profile stays. */
  reset(): Promise<void>;
}
