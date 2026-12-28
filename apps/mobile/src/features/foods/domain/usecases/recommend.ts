import type { FoodCategory, FoodCategoryPreference } from '@/types/api';

/** Catalogue categories that match each onboarding food-category preference. */
export const PREFERENCE_CATEGORIES: Record<FoodCategoryPreference, string[]> = {
  nigerian: ['soups_stews', 'swallows', 'prepared_meals'],
  african: ['soups_stews', 'tubers', 'legumes'],
  continental: ['breakfast', 'prepared_meals', 'desserts'],
  vegetarian: ['legumes', 'vegetables'],
  vegan: ['legumes', 'vegetables', 'fruits'],
  seafood: ['fish_seafood'],
  meat_poultry: ['meat_poultry'],
  dairy: ['dairy'],
  fruits_vegetables: ['fruits', 'vegetables'],
  grains_cereals: ['rice_grains', 'breakfast'],
};

/**
 * Categories to suggest: those matching the user's stated preferences, else the largest top-level categories.
 * `fromPreferences` tells the screen which explanation to show.
 */
export function recommendedCategories(
  categories: FoodCategory[],
  prefs: FoodCategoryPreference[],
  max = 4,
): { items: FoodCategory[]; fromPreferences: boolean } {
  const bySlug = new Map(categories.map((c) => [c.slug, c]));
  const wanted: FoodCategory[] = [];
  for (const p of prefs) {
    for (const slug of PREFERENCE_CATEGORIES[p] ?? []) {
      const c = bySlug.get(slug);
      if (c && c.count > 0 && !wanted.includes(c)) wanted.push(c);
    }
  }
  if (wanted.length > 0) return { items: wanted.slice(0, max), fromPreferences: true };
  const top = categories.filter((c) => c.parent === null && c.count > 0).sort((a, b) => b.count - a.count);
  return { items: top.slice(0, max), fromPreferences: false };
}
