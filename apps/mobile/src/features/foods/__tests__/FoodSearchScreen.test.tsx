/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { renderWithProviders } from '@/test-utils/render';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), back: jest.fn(), setParams: jest.fn() },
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
  foodsApi: { list: jest.fn(), search: jest.fn(), recentSearches: jest.fn(), clearRecentSearches: jest.fn() },
}));

import { foodsApi, profileApi } from '@/services/api/endpoints';
import { FoodSearchScreen } from '../presentation/screens/FoodSearchScreen';
import { makeFood } from '../test-fixtures';

const api = foodsApi as unknown as { list: jest.Mock; search: jest.Mock; recentSearches: jest.Mock; clearRecentSearches: jest.Mock };
const prof = profileApi as unknown as { get: jest.Mock };

beforeEach(() => {
  Object.values(api).forEach((m) => m.mockReset());
  mockPush.mockReset();
  prof.get.mockReset();
  prof.get.mockResolvedValue({ allergies: [{ allergen: 'peanut', custom_name: null, severity: 'severe', notes: null }], allergy_status: 'has_allergies' });
  api.recentSearches.mockResolvedValue([{ query: 'ofada stew', searched_at: '2026-12-11T10:00:00Z' }]);
  api.clearRecentSearches.mockResolvedValue(undefined);
  api.search.mockResolvedValue({ items: [makeFood('m', 'Moi moi')], next_cursor: null, total: 1 });
  api.list.mockResolvedValue({ items: [makeFood('j', 'Jollof rice')], next_cursor: null, total: 1 });
});

describe('FoodSearchScreen', () => {
  it('suggests recent and example searches before the user types', async () => {
    await renderWithProviders(<FoodSearchScreen />);
    expect(await screen.findByText('ofada stew')).toBeTruthy();
    expect(screen.getByText('egusi')).toBeTruthy();
    expect(screen.getByText('efo riro')).toBeTruthy();
    expect(api.search).not.toHaveBeenCalled();
    expect(api.list).not.toHaveBeenCalled();
  });

  it('debounces typing into one search and sends the user’s allergens as exclusions', async () => {
    await renderWithProviders(<FoodSearchScreen />);
    const input = screen.getByLabelText('Search foods');
    await act(async () => {
      fireEvent.changeText(input, 'mo');
      fireEvent.changeText(input, 'moin');
      fireEvent.changeText(input, 'moin moin');
    });
    expect(await screen.findByText('Moi moi')).toBeTruthy();
    expect(api.search).toHaveBeenCalledTimes(1);
    const q = api.search.mock.calls[0][0];
    expect(q.q).toBe('moin moin');
    expect(q.for_me).toBe(true);
    expect(q.exclude_allergens).toEqual(['peanut']);
    expect(screen.getByText('1 food for “moin moin”')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByText('Moi moi')));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/foods/[id]', params: { id: 'm' } });
  });

  it('shows each item’s eligibility and data-quality badge', async () => {
    api.search.mockResolvedValue({
      items: [makeFood('s', 'Beef suya', { eligibility: { status: 'excluded', reasons: [] } }), makeFood('o', 'Ogbono soup', { has_nutrition: false, per_100g: null, per_serving: null })],
      next_cursor: null,
      total: 2,
    });
    await renderWithProviders(<FoodSearchScreen />);
    await act(async () => fireEvent.press(screen.getByText('suya')));
    expect(await screen.findByText('Not for you')).toBeTruthy();
    expect(screen.getByText('Estimate')).toBeTruthy();
    expect(screen.getByText('No nutrition data yet')).toBeTruthy();
  });

  it('applies filters from the sheet', async () => {
    await renderWithProviders(<FoodSearchScreen />);
    await act(async () => fireEvent.press(screen.getByText('Filters and sorting')));
    await act(async () => fireEvent.press(screen.getByText('Vegan')));
    await act(async () => fireEvent.press(screen.getByText('Grilled')));
    await act(async () => fireEvent.press(screen.getByText('15 g+ protein')));
    await act(async () => fireEvent.press(screen.getByText('Recently added')));
    await act(async () => fireEvent.press(screen.getByText('Show results')));
    await waitFor(() => expect(api.list).toHaveBeenCalled());
    const q = api.list.mock.calls.at(-1)?.[0];
    expect(q).toMatchObject({ attribute: 'vegan', preparation_method: 'grilled', min_protein: 15, sort: 'newest' });
    expect(screen.getByText('Filters and sorting (3)')).toBeTruthy();
  });

  it('shows an empty state and an error state', async () => {
    api.search.mockResolvedValue({ items: [], next_cursor: null, total: 0 });
    await renderWithProviders(<FoodSearchScreen />);
    await act(async () => fireEvent.press(screen.getByText('egusi')));
    expect(await screen.findByText(/No foods found/)).toBeTruthy();
    api.search.mockRejectedValue(new Error('down'));
    await act(async () => fireEvent.changeText(screen.getByLabelText('Search foods'), 'jollof'));
    expect(await screen.findByText("Couldn't load foods")).toBeTruthy();
  });
});
