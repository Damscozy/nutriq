import type { Food, FoodDetail, FoodServings } from '@/types/api';

/** Shared builders for foods feature tests (kept outside __tests__ so jest does not run it as a suite). */
export function makeFood(id: string, name: string, over: Partial<Food> = {}): Food {
  return {
    id,
    slug: id,
    name,
    local_names: [],
    category: 'jollof_rice',
    category_name: 'Jollof rice',
    root_category: 'rice_grains',
    food_type: 'prepared_food',
    cuisine: 'Nigerian',
    country_code: 'NG',
    region: null,
    preparation_method: null,
    image_url: null,
    description: '',
    ingredients: [],
    serving_size_g: 250,
    serving_description: '1 plate',
    has_nutrition: true,
    per_100g: { calories: 150, protein_g: 3, carbs_g: 25, fat_g: 4, fiber_g: null },
    per_serving: { calories: 375, protein_g: 7, carbs_g: 62, fat_g: 10 },
    diet_tags: [],
    allergens: [],
    allergen_status: 'derived',
    price_estimate: null,
    source: { name: 'NutriQ recipe estimate', reference: null, verification_status: 'estimated' },
    status: 'active',
    created_at: '2026-12-01T00:00:00Z',
    ...over,
  };
}

const nutrient = (code: string, name: string, unit: 'kcal' | 'g', amount: number) => ({
  code,
  name,
  unit,
  amount,
  per_quantity: 100,
  per_unit: 'g' as const,
  basis: 'measured' as const,
  verification_status: 'verified' as const,
  source_id: 'usda',
  source_reference: 'FDC 168878',
  reviewed_at: null,
});

export function makeDetail(over: Partial<FoodDetail> = {}): FoodDetail {
  return {
    ...makeFood('f1', 'White rice (boiled)', {
      slug: 'white-rice-boiled',
      local_names: ['Plain rice'],
      category: 'white_rice',
      category_name: 'White rice',
      food_type: 'ingredient',
      cuisine: null,
      country_code: null,
      preparation_method: 'boiled',
      description: 'Long-grain rice.',
      serving_size_g: 158,
      serving_description: '1 cup',
      per_100g: { calories: 130, protein_g: 2.7, carbs_g: 28.2, fat_g: 0.3, fiber_g: 0.4 },
      per_serving: { calories: 205, protein_g: 4.3, carbs_g: 44.5, fat_g: 0.4 },
      diet_tags: ['vegan'],
      source: { name: 'USDA FoodData Central, SR Legacy', reference: 'FDC 168878', verification_status: 'verified' },
      is_favourite: false,
    }),
    preparation_method_detail: { slug: 'boiled', name: 'Boiled' },
    nutrients: [
      nutrient('energy_kcal', 'Energy', 'kcal', 130),
      nutrient('protein', 'Protein', 'g', 2.69),
      nutrient('carbohydrate', 'Carbohydrate', 'g', 28.17),
      nutrient('fat', 'Total fat', 'g', 0.28),
    ],
    missing_nutrients: ['vitamin_d'],
    servings: [],
    allergen_details: [],
    dietary_attributes: [{ code: 'vegan', name: 'Vegan', value: true, basis: 'derived', verification_status: 'unverified' }],
    translations: [{ language_code: 'en', region: null, display_name: 'White rice (boiled)', alternative_names: ['Plain rice'], notes: null }],
    ingredient_details: [],
    images: [],
    sources: [
      {
        id: 'usda',
        slug: 'usda-fdc-sr-legacy',
        name: 'USDA FoodData Central, SR Legacy',
        kind: 'composition_database',
        publisher: 'USDA ARS',
        version: '2018-04',
        url: 'https://fdc.nal.usda.gov/',
        licence: 'Public domain (CC0 1.0)',
        attribution: null,
        access_date: null,
      },
    ],
    verification: { status: 'verified', basis: 'measured', reviewed_at: null, summary: 'Values match the cited food composition database record.' },
    nutrient_definitions: [{ code: 'vitamin_d', name: 'Vitamin D', unit: 'µg' }],
    eligibility: { status: 'eligible', reasons: [] },
    ...over,
  };
}

export const riceServings: FoodServings = {
  food_id: 'f1',
  servings: [
    {
      id: 'cup',
      label: '1 cup',
      description: null,
      volume_ml: 237,
      quantity: 1,
      unit: 'cup',
      grams: 158,
      is_default: true,
      basis: 'measured',
      verification_status: 'verified',
      source_id: 'usda',
      source_reference: null,
    },
  ],
  conversions: [
    { unit: 'g', grams_per_unit: 1, basis: 'mass', note: '' },
    { unit: 'cup', grams_per_unit: 158, basis: 'serving', note: '' },
  ],
};
