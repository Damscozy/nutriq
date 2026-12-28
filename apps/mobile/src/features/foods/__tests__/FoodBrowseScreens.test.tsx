/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { act, fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test-utils/render';

const mockPush = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), back: jest.fn(), setParams: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/components/ui/States', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    CardSkeleton: () => <Text>Loading</Text>,
    ErrorState: ({ title }: { title: string }) => <Text>{title}</Text>,
    EmptyState: ({ title, message }: { title: string; message: string }) => <Text>{`${title}: ${message}`}</Text>,
  };
});
jest.mock('@/components/ui/OfflineBanner', () => ({ OfflineBanner: () => null }));
jest.mock('@/services/api/endpoints', () => ({
  profileApi: { get: jest.fn() },
  foodsApi: { list: jest.fn(), search: jest.fn(), categories: jest.fn(), category: jest.fn(), popular: jest.fn(), favourites: jest.fn() },
}));

import { foodsApi, profileApi } from '@/services/api/endpoints';
import { writeJSON, StorageKeys } from '@/services/storage/async';
import type { FoodCategory } from '@/types/api';
import { FavouriteFoodsScreen } from '../presentation/screens/FavouriteFoodsScreen';
import { FoodCategoryScreen } from '../presentation/screens/FoodCategoryScreen';
import { FoodDiscoveryScreen } from '../presentation/screens/FoodDiscoveryScreen';
import { makeFood } from '../test-fixtures';

const api = foodsApi as unknown as Record<'list' | 'search' | 'categories' | 'category' | 'popular' | 'favourites', jest.Mock>;
const prof = profileApi as unknown as { get: jest.Mock };

const cat = (slug: string, name: string, count: number, parent: string | null = null): FoodCategory => ({
  slug,
  name,
  parent,
  sort_order: 0,
  description: '',
  image_url: null,
  is_active: true,
  count,
});
const categories = [
  cat('rice_grains', 'Rice & grains', 12),
  cat('jollof_rice', 'Jollof rice', 3, 'rice_grains'),
  cat('fish_seafood', 'Fish & seafood', 8),
  cat('soups_stews', 'Soups & stews', 10),
  cat('desserts', 'Desserts', 0),
];
const page = (items: ReturnType<typeof makeFood>[]) => ({ items, next_cursor: null, total: items.length });

beforeEach(async () => {
  Object.values(api).forEach((m) => m.mockReset());
  mockPush.mockReset();
  mockParams = {};
  prof.get.mockReset();
  prof.get.mockResolvedValue({ allergies: [], allergy_status: 'none', food_categories: ['seafood'] });
  api.categories.mockResolvedValue(categories);
  api.popular.mockResolvedValue([]);
  api.list.mockResolvedValue(page([makeFood('j', 'Jollof rice')]));
  api.favourites.mockResolvedValue(page([]));
  await writeJSON(StorageKeys.recentlyViewedFoods, []);
});

describe('FoodDiscoveryScreen', () => {
  it('shows featured dishes, recommended and top-level categories, favourites and recently viewed', async () => {
    api.favourites.mockResolvedValue(page([makeFood('f', 'Efo riro')]));
    api.popular.mockResolvedValue([makeFood('p', 'Moi moi')]);
    await writeJSON(StorageKeys.recentlyViewedFoods, [{ id: 'r', name: 'Suya', viewed_at: '2026-12-11T10:00:00Z' }]);
    await renderWithProviders(<FoodDiscoveryScreen />);

    expect(await screen.findByText('Jollof rice')).toBeTruthy();
    expect(api.list.mock.calls[0][0]).toMatchObject({ cuisine: 'Nigerian', food_type: 'prepared_food', for_me: true });
    expect(await screen.findByText('Your favourites')).toBeTruthy();
    expect(screen.getByText('Efo riro')).toBeTruthy();
    expect(await screen.findByText('Suya')).toBeTruthy();
    expect(screen.getByText('Moi moi')).toBeTruthy();
    // Seafood preference maps to the fish category; the empty desserts category and subcategories are hidden.
    expect(await screen.findByText('From the food preferences in your profile.')).toBeTruthy();
    expect(screen.queryByText(/Desserts/)).toBeNull();
    expect(screen.getAllByText(/Fish & seafood/).length).toBe(2);

    await act(async () => fireEvent.press(screen.getByTestId('discovery-search')));
    expect(mockPush).toHaveBeenCalledWith('/foods/search');
    await act(async () => fireEvent.press(screen.getAllByText(/Soups & stews/)[0]!));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/foods/category/[slug]', params: { slug: 'soups_stews' } });
  });

  it('hides empty sections and shows an error for categories', async () => {
    api.categories.mockRejectedValue(new Error('down'));
    await renderWithProviders(<FoodDiscoveryScreen />);
    expect(await screen.findByText("Couldn't load categories")).toBeTruthy();
    expect(screen.queryByText('Your favourites')).toBeNull();
    expect(screen.queryByText('Recently viewed')).toBeNull();
    expect(screen.queryByText('Popular with NutriQ users')).toBeNull();
  });
});

describe('FoodCategoryScreen', () => {
  it('lists foods in the category and narrows to a subcategory', async () => {
    mockParams = { slug: 'rice_grains' };
    api.category.mockResolvedValue({
      ...cat('rice_grains', 'Rice & grains', 12),
      path: [{ slug: 'rice_grains', name: 'Rice & grains' }],
      subcategories: [cat('jollof_rice', 'Jollof rice', 3, 'rice_grains'), cat('ofada_rice', 'Ofada rice', 0, 'rice_grains')],
    });
    await renderWithProviders(<FoodCategoryScreen />);
    expect(await screen.findByText('Jollof rice (3)')).toBeTruthy();
    expect(screen.queryByText(/Ofada rice/)).toBeNull();
    expect(api.list.mock.calls[0][0]).toMatchObject({ category: 'rice_grains', for_me: true });
    await act(async () => fireEvent.press(screen.getByText('Jollof rice (3)')));
    expect(api.list.mock.calls.at(-1)?.[0]).toMatchObject({ category: 'jollof_rice' });
  });

  it('shows an error when the category does not load', async () => {
    mockParams = { slug: 'nope' };
    api.category.mockRejectedValue(new Error('not found'));
    await renderWithProviders(<FoodCategoryScreen />);
    expect(await screen.findByText("Couldn't load this category")).toBeTruthy();
  });
});

describe('FavouriteFoodsScreen', () => {
  it('lists favourites and opens one', async () => {
    api.favourites.mockResolvedValue(page([makeFood('f', 'Efo riro')]));
    await renderWithProviders(<FavouriteFoodsScreen />);
    await act(async () => fireEvent.press(await screen.findByText('Efo riro')));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/foods/[id]', params: { id: 'f' } });
  });

  it('shows an empty state', async () => {
    await renderWithProviders(<FavouriteFoodsScreen />);
    expect(await screen.findByText(/No favourites yet/)).toBeTruthy();
  });
});
