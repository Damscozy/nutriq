/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test-utils/render';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn() },
  Stack: { Screen: () => null },
}));
jest.mock('@/components/ui/States', () => {
  const { Pressable, Text, View } = jest.requireActual('react-native');
  return {
    CardSkeleton: () => <Text>Loading</Text>,
    ErrorState: () => <Text>Error</Text>,
    EmptyState: ({ title, message, actionLabel, onAction }: { title: string; message: string; actionLabel?: string; onAction?: () => void }) => (
      <View>
        <Text>{title}</Text>
        <Text>{message}</Text>
        {actionLabel ? (
          <Pressable onPress={onAction}>
            <Text>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    ),
  };
});
jest.mock('@/services/api/endpoints', () => ({
  recommendationsApi: { foods: jest.fn(), feedback: jest.fn(), preferences: jest.fn(), setPreference: jest.fn(), reset: jest.fn() },
}));

import { router } from 'expo-router';

import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { recommendationsApi } from '@/services/api/endpoints';

import { InferredPreferencesScreen } from '../presentation/screens/InferredPreferencesScreen';
import { RecommendationsScreen } from '../presentation/screens/RecommendationsScreen';

const api = recommendationsApi as unknown as Record<'foods' | 'feedback' | 'preferences' | 'setPreference' | 'reset', jest.Mock>;

const suggestion = {
  food_id: 'food-1',
  name: 'Jollof rice',
  category: 'rice-dishes',
  cuisine: 'nigerian',
  image_url: null,
  serving_description: '1 cup (200 g)',
  verification_status: 'estimated',
  score: 4,
  reasons: [
    { code: 'favourite', text: 'One of your favourites', weight: 3 },
    { code: 'local', text: 'Popular where you live', weight: 1 },
    { code: 'recently_eaten', text: 'You had this in the last few days', weight: -1 },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  api.foods.mockResolvedValue({ slot: 'lunch', suggestions: [suggestion], filtered: { safety: 2, disliked: 0, feedback: 0 } });
  api.feedback.mockResolvedValue({ id: 'fb1' });
});

it('shows suggestions with their reasons and records a reaction', async () => {
  await renderWithProviders(<RecommendationsScreen />);
  expect(await screen.findByText('Jollof rice')).toBeTruthy();
  expect(api.foods).toHaveBeenCalledWith('lunch', expect.anything());
  expect(screen.getByText('• One of your favourites')).toBeTruthy();
  expect(screen.getByText('• You had this in the last few days')).toBeTruthy();

  await fireEvent.press(screen.getByText('Tell us what you think'));
  await fireEvent.press(screen.getByText('Too expensive'));
  expect(api.feedback).toHaveBeenCalledWith({ food_id: 'food-1', signal: 'too_expensive', slot: 'lunch' });
  expect(await screen.findByText('We will suggest it less often.')).toBeTruthy();
});

it('opens the food and switches meal', async () => {
  await renderWithProviders(<RecommendationsScreen />);
  await fireEvent.press(await screen.findByText('Jollof rice'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/foods/[id]', params: { id: 'food-1' } });
  await fireEvent.press(screen.getByText('Breakfast'));
  expect(api.foods).toHaveBeenCalledWith('breakfast', expect.anything());
});

it('explains an empty list caused by safety filtering', async () => {
  api.foods.mockResolvedValue({ slot: 'lunch', suggestions: [], filtered: { safety: 45, disliked: 0, feedback: 0 } });
  await renderWithProviders(<RecommendationsScreen />);
  expect(await screen.findByText(/We left out 45 foods/)).toBeTruthy();
});

it('lets the user confirm or reject a learned preference and reset everything', async () => {
  const item = {
    dimension: 'cuisine',
    key: 'ghanaian',
    label: 'Ghanaian',
    score: 2,
    direction: 'likes',
    evidence_count: 2,
    status: 'inferred',
    updated_at: '2026-12-11T10:00:00Z',
  };
  api.preferences.mockResolvedValue({ items: [item] });
  api.setPreference.mockResolvedValue({ items: [{ ...item, status: 'confirmed' }] });
  api.reset.mockResolvedValue(undefined);

  await renderWithProviders(
    <>
      <InferredPreferencesScreen />
      <ConfirmSheet />
    </>,
  );
  expect(await screen.findByText('You seem to like Ghanaian')).toBeTruthy();
  expect(screen.getByText(/based on 2 reactions/)).toBeTruthy();

  await fireEvent.press(screen.getByText("That's right"));
  expect(api.setPreference).toHaveBeenCalledWith({ dimension: 'cuisine', key: 'ghanaian', status: 'confirmed' });
  expect(await screen.findByText(/You confirmed this/)).toBeTruthy();

  api.preferences.mockResolvedValue({ items: [] });
  await fireEvent.press(screen.getByText('Clear personalisation'));
  expect(api.reset).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Clear' }));
  expect(api.reset).toHaveBeenCalled();
  expect(await screen.findByText('Everything was cleared.')).toBeTruthy();
});
