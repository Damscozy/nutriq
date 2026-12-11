/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { act, fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test-utils/render';
import type { FoodDetail, FoodServings } from '@/types/api';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: 'f1' }),
}));
jest.mock('@/components/ui/States', () => {
  const { Text } = jest.requireActual('react-native');
  return { CardSkeleton: () => <Text>Loading</Text>, ErrorState: () => <Text>Error</Text>, EmptyState: () => <Text>Empty</Text> };
});
jest.mock('@/services/api/endpoints', () => ({
  profileApi: { get: jest.fn() },
  foodsApi: { get: jest.fn(), servings: jest.fn() },
}));

import { foodsApi, profileApi } from '@/services/api/endpoints';
import { FoodDetailScreen } from '../screens/FoodDetailScreen';

const api = foodsApi as unknown as { get: jest.Mock; servings: jest.Mock };
const prof = profileApi as unknown as { get: jest.Mock };

const nutrient = (code: string, name: string, unit: string, amount: number) => ({
  code, name, unit, amount, per_quantity: 100, per_unit: 'g', basis: 'measured', verification_status: 'verified',
  source_id: 'usda', source_reference: 'FDC 168878', reviewed_at: null,
});

function food(over: Partial<FoodDetail> = {}): FoodDetail {
  return {
    id: 'f1', slug: 'white-rice-boiled', name: 'White rice (boiled)', local_names: ['Plain rice'], category: 'rice_grains', category_name: 'Rice & grains',
    food_type: 'ingredient', cuisine: null, country_code: null, preparation_method: 'boiled', image_url: null, description: 'Long-grain rice.',
    ingredients: [], serving_size_g: 158, serving_description: '1 cup', has_nutrition: true,
    per_100g: { calories: 130, protein_g: 2.7, carbs_g: 28.2, fat_g: 0.3, fiber_g: 0.4 }, per_serving: { calories: 205, protein_g: 4.3, carbs_g: 44.5, fat_g: 0.4 },
    diet_tags: ['vegan'], allergens: [], price_estimate: null, source: { name: 'USDA FoodData Central, SR Legacy', reference: 'FDC 168878', verification_status: 'verified' },
    status: 'active', preparation_method_detail: { slug: 'boiled', name: 'Boiled' },
    nutrients: [nutrient('energy_kcal', 'Energy', 'kcal', 130), nutrient('protein', 'Protein', 'g', 2.69)] as FoodDetail['nutrients'],
    missing_nutrients: ['vitamin_d'], servings: [], allergen_details: [], dietary_attributes: ['vegan'], ingredient_details: [], images: [],
    sources: [{ id: 'usda', slug: 'usda-fdc-sr-legacy', name: 'USDA FoodData Central, SR Legacy', kind: 'composition_database', publisher: 'USDA ARS', version: '2018-04', url: 'https://fdc.nal.usda.gov/' }],
    verification: { status: 'verified', basis: 'measured', reviewed_at: null, summary: 'Values match the cited food composition database record.' },
    nutrient_definitions: [{ code: 'vitamin_d', name: 'Vitamin D', unit: 'µg' }],
    ...over,
  };
}

const servings: FoodServings = {
  food_id: 'f1',
  servings: [{ id: 'cup', label: '1 cup', quantity: 1, unit: 'cup', grams: 158, is_default: true, basis: 'measured', verification_status: 'verified', source_id: 'usda', source_reference: null }],
  conversions: [
    { unit: 'g', grams_per_unit: 1, basis: 'mass', note: '' },
    { unit: 'cup', grams_per_unit: 158, basis: 'serving', note: '' },
  ],
};

beforeEach(() => {
  Object.values(api).forEach((m) => m.mockReset());
  prof.get.mockReset();
  prof.get.mockResolvedValue({ allergies: [], allergy_status: 'none_known' });
  api.servings.mockResolvedValue(servings);
});

describe('FoodDetailScreen', () => {
  it('shows the default serving and updates values as the portion changes', async () => {
    api.get.mockResolvedValue(food());
    await renderWithProviders(<FoodDetailScreen />);
    expect(await screen.findByText('White rice (boiled)')).toBeTruthy();
    expect(screen.getByText('Verified source')).toBeTruthy();
    expect(screen.getByTestId('portion-grams').props.children).toEqual(['For ', 158, ' g']);
    expect(screen.getByTestId('nutrient-energy_kcal')).toHaveTextContent('205 kcal'); // 130 × 1.58 = 205.4

    await act(async () => fireEvent.press(screen.getByLabelText('Increase amount')));
    expect(screen.getByTestId('nutrient-energy_kcal')).toHaveTextContent('308 kcal'); // 1.5 cups = 237 g

    await act(async () => fireEvent.press(screen.getByLabelText('g')));
    expect(screen.getByTestId('nutrient-energy_kcal')).toHaveTextContent('130 kcal');
    await act(async () => fireEvent.changeText(screen.getByTestId('portion-amount'), '250'));
    expect(screen.getByTestId('nutrient-protein')).toHaveTextContent('6.7 g');

    await act(async () => fireEvent.changeText(screen.getByTestId('portion-amount'), '0'));
    expect(screen.getByText('Enter an amount greater than zero.')).toBeTruthy();
    // Missing nutrients are named, not shown as zero.
    await act(async () => fireEvent.changeText(screen.getByTestId('portion-amount'), '100'));
    expect(screen.getByText(/Not available for this food: Vitamin D/)).toBeTruthy();
    expect(screen.getByText('USDA FoodData Central, SR Legacy')).toBeTruthy();
  });

  it('warns about the user’s own allergens', async () => {
    prof.get.mockResolvedValue({ allergies: [{ allergen: 'fish', custom_name: null, severity: 'severe', notes: null }], allergy_status: 'has_allergies' });
    api.get.mockResolvedValue(food({ name: 'Egusi soup', allergen_details: [{ allergen: 'fish', presence: 'contains', notes: null }] }));
    await renderWithProviders(<FoodDetailScreen />);
    expect(await screen.findByText(/Contains your allergen: Fish/)).toBeTruthy();
    expect(screen.getByText('Contains fish')).toBeTruthy();
  });

  it('shows no numbers when the catalogue has none', async () => {
    api.get.mockResolvedValue(
      food({ name: 'Ogbono soup', nutrients: [], has_nutrition: false, per_100g: null, per_serving: null,
        verification: { status: 'none', basis: 'none', reviewed_at: null, summary: 'No nutrition data is available for this food yet.' } }),
    );
    await renderWithProviders(<FoodDetailScreen />);
    expect(await screen.findByText('No nutrition data yet')).toBeTruthy();
    expect(screen.getByText(/don't have reliable nutrition values/)).toBeTruthy();
    expect(screen.queryByTestId('nutrient-energy_kcal')).toBeNull();
  });

  it('shows an error state when loading fails', async () => {
    api.get.mockRejectedValue(new Error('offline'));
    await renderWithProviders(<FoodDetailScreen />);
    expect(await screen.findByText('Error')).toBeTruthy();
  });
});
