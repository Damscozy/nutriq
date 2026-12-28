import type { FoodSort, FoodType } from '@/types/api';

import type { FoodQuery } from '../models/food';

export interface FoodFilters {
  foodType?: FoodType;
  preparationMethod?: string;
  attribute?: string;
  nutrition?: 'high_protein' | 'lower_energy';
  sort?: FoodSort;
  hideMyAllergens: boolean;
}

export const EMPTY_FILTERS: FoodFilters = { hideMyAllergens: true };

/** Count of filters that narrow results (sort and the allergen default are not counted). */
export function activeFilterCount(f: FoodFilters): number {
  return [f.foodType, f.preparationMethod, f.attribute, f.nutrition].filter(Boolean).length;
}

/** Drops the narrowing filters; sorting and the allergen choice stay. */
export function clearFilters(f: FoodFilters): FoodFilters {
  return { ...EMPTY_FILTERS, sort: f.sort, hideMyAllergens: f.hideMyAllergens };
}

/** Picks a filter value, or clears it when it was already picked. */
export function toggleFilter<K extends keyof FoodFilters>(f: FoodFilters, key: K, value: FoodFilters[K]): FoodFilters {
  return { ...f, [key]: f[key] === value ? undefined : value };
}

/** Turns the chosen filters into API query parameters. */
export function filtersToQuery(f: FoodFilters, myAllergens: string[]): Partial<FoodQuery> {
  return {
    food_type: f.foodType,
    preparation_method: f.preparationMethod,
    attribute: f.attribute,
    min_protein: f.nutrition === 'high_protein' ? 15 : undefined,
    max_kcal: f.nutrition === 'lower_energy' ? 150 : undefined,
    sort: f.sort,
    exclude_allergens: f.hideMyAllergens && myAllergens.length > 0 ? myAllergens : undefined,
  };
}
