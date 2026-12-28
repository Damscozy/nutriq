import { fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  router: { back: jest.fn() },
}));

jest.mock('../presentation/queries', () => ({
  useFoodSearch: jest.fn(),
  usePopularFoods: jest.fn(),
  useFoodsByIds: jest.fn(),
  usePreferencesQuery: jest.fn(),
  useProfile: jest.fn(),
  useUpdatePreferences: jest.fn(),
}));

import { router } from 'expo-router';
import { AppThemeProvider } from '@/theme';
import { FoodsEditor } from '../presentation/components/FoodsEditor';
import {
  useFoodsByIds,
  useFoodSearch,
  usePopularFoods,
  usePreferencesQuery,
  useProfile,
  useUpdatePreferences,
} from '../presentation/queries';

const wrap = (ui: React.ReactElement) => render(<AppThemeProvider>{ui}</AppThemeProvider>);

describe('FoodsEditor & FoodPicker', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useProfile as jest.Mock).mockReturnValue({ data: { country_code: 'NG' } });
    (usePopularFoods as jest.Mock).mockReturnValue({
      data: { items: [{ id: 'f1', name: 'Jollof Rice' }, { id: 'f2', name: 'Moi Moi' }] },
      isFetching: false,
      isError: false,
    });
    (useFoodSearch as jest.Mock).mockReturnValue({
      data: { items: [] },
      isFetching: false,
      isError: false,
    });
  });

  it('renders loading skeleton and error retry states', async () => {
    (usePreferencesQuery as jest.Mock).mockReturnValue({ data: undefined, isError: false, refetch: jest.fn() });
    (useFoodsByIds as jest.Mock).mockReturnValue({ data: undefined, isError: false, refetch: jest.fn() });
    await wrap(<FoodsEditor />);
    expect(await screen.findByLabelText('Loading')).toBeTruthy();

    const refetch = jest.fn();
    (usePreferencesQuery as jest.Mock).mockReturnValue({ data: undefined, isError: true, error: new Error('fail'), refetch });
    await wrap(<FoodsEditor />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('picks foods, manages excluded ingredients, searches, and saves', async () => {
    const mutate = jest.fn((_body, opts) => opts?.onSuccess?.());
    (useUpdatePreferences as jest.Mock).mockReturnValue({ mutate, isPending: false, error: null });
    (usePreferencesQuery as jest.Mock).mockReturnValue({
      data: { favourite_food_ids: ['f1'], disliked_food_ids: [], excluded_ingredients: ['pork'], intolerances: [] },
      isError: false,
    });
    (useFoodsByIds as jest.Mock).mockReturnValue({
      data: { items: [{ id: 'f1', name: 'Jollof Rice' }] },
      isError: false,
    });

    await wrap(<FoodsEditor />);
    expect(await screen.findByText('Favourite foods')).toBeTruthy();

    // Add popular option "+ Moi Moi" to favourites
    const [firstOption] = screen.getAllByText('+ Moi Moi');
    if (!firstOption) throw new Error('Expected + Moi Moi option');
    await fireEvent.press(firstOption);

    // Add & remove excluded ingredient
    await fireEvent.changeText(screen.getByPlaceholderText('e.g. pork, pepper'), 'shrimp');
    await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByRole('button', { name: 'Remove shrimp' })).toBeTruthy();

    // Search with no matches
    await fireEvent.changeText(screen.getByLabelText('Search foods for Favourite foods'), 'xyz');
    expect(await screen.findByText(/No foods match/)).toBeTruthy();

    // Save
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));
    expect(mutate).toHaveBeenCalledWith(
      {
        favourite_food_ids: ['f1', 'f2'],
        disliked_food_ids: [],
        excluded_ingredients: ['pork', 'shrimp'],
        intolerances: [],
      },
      expect.any(Object),
    );
    expect(router.back).toHaveBeenCalled();
  });
});
