/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { act, fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test-utils/render';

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
  foodsApi: { get: jest.fn(), servings: jest.fn(), addFavourite: jest.fn(), removeFavourite: jest.fn() },
}));

import { foodsApi, profileApi } from '@/services/api/endpoints';
import { readRecentlyViewed } from '../data/datasources/recentlyViewed';
import { FoodDetailScreen } from '../presentation/screens/FoodDetailScreen';
import { makeDetail, riceServings } from '../test-fixtures';

const api = foodsApi as unknown as { get: jest.Mock; servings: jest.Mock; addFavourite: jest.Mock; removeFavourite: jest.Mock };
const prof = profileApi as unknown as { get: jest.Mock };

beforeEach(() => {
  Object.values(api).forEach((m) => m.mockReset());
  prof.get.mockReset();
  prof.get.mockResolvedValue({ allergies: [], allergy_status: 'none_known', food_categories: [] });
  api.servings.mockResolvedValue(riceServings);
});

describe('FoodDetailScreen', () => {
  it('shows the default serving and updates values as the portion changes', async () => {
    api.get.mockResolvedValue(makeDetail());
    await renderWithProviders(<FoodDetailScreen />);
    expect(await screen.findByText('White rice (boiled)')).toBeTruthy();
    expect(screen.getByText('Verified source')).toBeTruthy();
    expect(screen.getByTestId('portion-grams').props.children).toEqual(['For ', 158, ' g']);
    expect(screen.getByTestId('nutrient-energy_kcal')).toHaveTextContent('205 kcal'); // 130 × 1.58 = 205.4
    expect(screen.getByTestId('summary-energy_kcal')).toHaveTextContent('205');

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
    expect(screen.getByText('Licence: Public domain (CC0 1.0)')).toBeTruthy();
    expect(screen.getByText('Suits your allergies and diet')).toBeTruthy();
  });

  it('shows the backend eligibility result and ingredient-level allergens', async () => {
    api.get.mockResolvedValue(
      makeDetail({
        name: 'Egusi soup',
        allergen_details: [
          { allergen: 'fish', name: 'Fish', presence: 'contains', notes: null, verification_status: 'unverified', via: 'Stockfish' },
          { allergen: 'shellfish', name: 'Shellfish', presence: 'may_contain', notes: null, verification_status: 'unverified', via: null },
        ],
        eligibility: {
          status: 'excluded',
          reasons: [{ code: 'CONTAINS_ALLERGEN', effect: 'exclude', message: 'Egusi soup contains fish (via Stockfish), which you must avoid.' }],
        },
      }),
    );
    await renderWithProviders(<FoodDetailScreen />);
    expect(await screen.findByText('Not suitable for you')).toBeTruthy();
    expect(screen.getByText(/contains fish \(via Stockfish\)/)).toBeTruthy();
    expect(screen.getByText('Contains fish (from Stockfish)')).toBeTruthy();
    expect(screen.getByText(/May contain shellfish/)).toBeTruthy();
  });

  it('never presents incomplete allergen data as allergen-free', async () => {
    api.get.mockResolvedValue(
      makeDetail({
        allergen_status: 'incomplete',
        eligibility: { status: 'insufficient_data', reasons: [{ code: 'ALLERGEN_DATA_INCOMPLETE', effect: 'insufficient', message: 'Allergen information is incomplete.' }] },
      }),
    );
    await renderWithProviders(<FoodDetailScreen />);
    expect(await screen.findByTestId('allergen-incomplete')).toBeTruthy();
    expect(screen.queryByText(/No common allergens are recorded/)).toBeNull();
    expect(screen.getByText("We can't confirm this is safe for you")).toBeTruthy();
  });

  it('toggles the favourite and remembers the food as recently viewed', async () => {
    api.get.mockResolvedValue(makeDetail());
    api.addFavourite.mockResolvedValue({ food_id: 'f1', is_favourite: true });
    await renderWithProviders(<FoodDetailScreen />);
    const btn = await screen.findByLabelText('Add to favourites');
    await act(async () => fireEvent.press(btn));
    expect(api.addFavourite).toHaveBeenCalledWith('f1');
    expect(await screen.findByLabelText('Remove from favourites')).toBeTruthy();
    expect((await readRecentlyViewed())[0]).toMatchObject({ id: 'f1', name: 'White rice (boiled)' });
  });

  it('rolls the favourite back when saving fails', async () => {
    api.get.mockResolvedValue(makeDetail());
    api.addFavourite.mockRejectedValue(new Error('offline'));
    await renderWithProviders(<FoodDetailScreen />);
    await act(async () => fireEvent.press(await screen.findByLabelText('Add to favourites')));
    expect(await screen.findByLabelText('Add to favourites')).toBeTruthy();
  });

  it('shows no numbers when the catalogue has none', async () => {
    api.get.mockResolvedValue(
      makeDetail({
        name: 'Ogbono soup',
        nutrients: [],
        has_nutrition: false,
        per_100g: null,
        per_serving: null,
        verification: { status: 'incomplete', basis: 'none', reviewed_at: null, summary: 'No reliable nutrition values yet.' },
      }),
    );
    await renderWithProviders(<FoodDetailScreen />);
    expect(await screen.findByText('Nutrition data incomplete')).toBeTruthy();
    expect(screen.getByText(/don't have reliable nutrition values/)).toBeTruthy();
    expect(screen.queryByTestId('nutrient-energy_kcal')).toBeNull();
  });

  it('shows an error state when loading fails', async () => {
    api.get.mockRejectedValue(new Error('offline'));
    await renderWithProviders(<FoodDetailScreen />);
    expect(await screen.findByText('Error')).toBeTruthy();
  });
});
