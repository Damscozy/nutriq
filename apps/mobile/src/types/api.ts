/** API types come from the shared contracts package (packages/api-contracts). Type-only: nothing is bundled. */
import type { FoodSort, FoodType } from '@nutriq/api-contracts';

export type * from '@nutriq/api-contracts';

/** Filters of the food list, as the app passes them around. */
export interface FoodQuery {
  q?: string;
  category?: string;
  food_type?: FoodType;
  cuisine?: string;
  ingredient?: string;
  diet?: string;
  country?: string;
  exclude_allergens?: string[];
  ids?: string[];
  has_nutrition?: boolean;
  preparation_method?: string;
  /** dietary attribute that must be true, e.g. vegan, halal, high_protein */
  attribute?: string;
  min_protein?: number;
  max_kcal?: number;
  /** add the signed-in user's eligibility and favourite flag to each item */
  for_me?: boolean;
  sort?: FoodSort;
  limit?: number;
  cursor?: string | null;
}
