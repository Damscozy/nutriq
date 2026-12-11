/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { act, fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test-utils/render';
import type { Food } from '@/types/api';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), back: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({}),
}));
jest.mock('@/components/ui/States', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    CardSkeleton: () => <Text>Loading</Text>,
    ErrorState: ({ title }: { title: string }) => <Text>{title}</Text>,
    EmptyState: ({ title, message }: { title: string; message: string }) => <Text>{`${title}: ${message}`}</Text>,
  };
});
jest.mock('@/services/api/endpoints', () => ({
  profileApi: { get: jest.fn() },
  foodsApi: { list: jest.fn(), search: jest.fn(), categories: jest.fn(), recentSearches: jest.fn(), clearRecentSearches: jest.fn(), popular: jest.fn() },
}));

import { foodsApi, profileApi } from '@/services/api/endpoints';
import { FoodsScreen } from '../screens/FoodsScreen';

const api = foodsApi as unknown as {
  list: jest.Mock;
  search: jest.Mock;
  categories: jest.Mock;
  recentSearches: jest.Mock;
  clearRecentSearches: jest.Mock;
  popular: jest.Mock;
};
const prof = profileApi as unknown as { get: jest.Mock };

function food(id: string, name: string, over: Partial<Food> = {}): Food {
  return {
    id, slug: id, name, local_names: [], category: 'rice_grains', category_name: 'Rice & grains', food_type: 'prepared_meal', cuisine: 'Nigerian',
    country_code: 'NG', preparation_method: null, image_url: null, description: '', ingredients: [], serving_size_g: 250, serving_description: '1 plate',
    has_nutrition: true, per_100g: { calories: 150, protein_g: 3, carbs_g: 25, fat_g: 4, fiber_g: null }, per_serving: { calories: 375, protein_g: 7, carbs_g: 62, fat_g: 10 },
    diet_tags: [], allergens: [], price_estimate: null, source: { name: 'NutriQ recipe estimate', reference: null, verification_status: 'pending_review' }, status: 'active',
    ...over,
  };
}

beforeEach(() => {
  Object.values(api).forEach((m) => m.mockReset());
  mockPush.mockReset();
  prof.get.mockReset();
  prof.get.mockResolvedValue({ allergies: [{ allergen: 'peanut', custom_name: null, severity: 'severe', notes: null }], allergy_status: 'has_allergies' });
  api.categories.mockResolvedValue([{ slug: 'rice_grains', name: 'Rice & grains', parent: null, count: 10 }]);
  api.recentSearches.mockResolvedValue([{ query: 'egusi', searched_at: '2026-12-11T10:00:00Z' }]);
  api.popular.mockResolvedValue([]);
  api.list.mockResolvedValue({ items: [food('j', 'Jollof rice')], next_cursor: null, total: 1 });
  api.clearRecentSearches.mockResolvedValue(undefined);
});

describe('FoodsScreen', () => {
  it('lists foods, hides the user’s allergens and opens a food', async () => {
    await renderWithProviders(<FoodsScreen />);
    expect(await screen.findByText('Jollof rice')).toBeTruthy();
    expect(screen.getByText('Estimate / review')).toBeTruthy();
    expect(screen.getByText('375 kcal · 1 plate')).toBeTruthy();
    // The user's peanut allergy is sent as an exclusion.
    const last = api.list.mock.calls.at(-1)?.[0];
    expect(last.exclude_allergens).toEqual(['peanut']);
    await act(async () => fireEvent.press(screen.getByText('Jollof rice')));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/foods/[id]', params: { id: 'j' } });
  });

  it('searches with the typed query and shows recent searches', async () => {
    api.search.mockResolvedValue({ items: [food('m', 'Moi moi')], next_cursor: null, total: 1 });
    await renderWithProviders(<FoodsScreen />);
    expect(await screen.findByText('egusi')).toBeTruthy();
    await act(async () => fireEvent.changeText(screen.getByLabelText('Search foods'), 'moin moin'));
    expect(await screen.findByText('Moi moi')).toBeTruthy();
    expect(api.search.mock.calls.at(-1)?.[0].q).toBe('moin moin');
    expect(screen.getByText('1 food for “moin moin”')).toBeTruthy();
  });

  it('shows an empty state and an error state', async () => {
    api.list.mockResolvedValue({ items: [], next_cursor: null, total: 0 });
    await renderWithProviders(<FoodsScreen />);
    expect(await screen.findByText(/No foods found/)).toBeTruthy();
  });

  it('shows an error when the catalogue cannot load', async () => {
    api.list.mockRejectedValue(new Error('down'));
    await renderWithProviders(<FoodsScreen />);
    expect(await screen.findByText("Couldn't load foods")).toBeTruthy();
  });

  it('labels foods without nutrition data', async () => {
    api.list.mockResolvedValue({ items: [food('o', 'Ogbono soup', { has_nutrition: false, per_100g: null, per_serving: null })], next_cursor: null, total: 1 });
    await renderWithProviders(<FoodsScreen />);
    expect(await screen.findByText('No nutrition data yet')).toBeTruthy();
  });
});
