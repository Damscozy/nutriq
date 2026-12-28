/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test-utils/render';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: 'food-1', name: 'Jollof rice' }),
}));
jest.mock('expo-constants', () => ({ expoConfig: { version: '1.2.3' } }));
jest.mock('@/services/api/endpoints', () => ({ feedbackApi: { submit: jest.fn(), list: jest.fn() } }));

import { feedbackApi } from '@/services/api/endpoints';
import { FeedbackScreen } from '../presentation/screens/FeedbackScreen';
import { FoodCorrectionScreen } from '../presentation/screens/FoodCorrectionScreen';

const api = feedbackApi as unknown as { submit: jest.Mock; list: jest.Mock };

beforeEach(() => {
  jest.clearAllMocks();
  api.submit.mockResolvedValue({ id: 'f1', status: 'new' });
  api.list.mockResolvedValue({
    items: [{ id: 'f0', kind: 'issue', status: 'resolved', resolution_note: 'Fixed in 1.2.3', rating: null }],
  });
});

it('sends a rating with app version and platform, and shows past feedback status', async () => {
  await renderWithProviders(<FeedbackScreen />);
  expect(await screen.findByText(/Report a problem · Resolved/)).toBeTruthy();
  expect(screen.getByText('Fixed in 1.2.3')).toBeTruthy();
  await fireEvent.press(screen.getByText('4 ★'));
  await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
  expect(api.submit).toHaveBeenCalledWith(expect.objectContaining({ kind: 'rating', rating: 4, app_version: '1.2.3', platform: 'ios' }));
  expect(await screen.findByText('Thank you')).toBeTruthy();
});

it('needs a message for a problem report', async () => {
  await renderWithProviders(<FeedbackScreen />);
  await fireEvent.press(screen.getByText('Report a problem'));
  await fireEvent.press(screen.getByText('Logging meals'));
  await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
  expect(api.submit).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Tell us more'), 'Water log did not save');
  await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
  expect(api.submit).toHaveBeenCalledWith(expect.objectContaining({ kind: 'issue', area: 'tracking', message: 'Water log did not save' }));
});

it('sends a food correction as a report for review', async () => {
  await renderWithProviders(<FoodCorrectionScreen />);
  expect(screen.getByText('Jollof rice')).toBeTruthy();
  await fireEvent.press(screen.getByText('Nutrition values'));
  await fireEvent.changeText(screen.getByLabelText('What should it be?'), 'About 180 kcal per 100 g');
  await fireEvent.changeText(screen.getByLabelText('Where is that from? (optional)'), 'pack label');
  await fireEvent.press(screen.getByText('Send report'));
  expect(api.submit).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: 'food_correction',
      food_id: 'food-1',
      correction: { field: 'nutrition', suggested_value: 'About 180 kcal per 100 g', source: 'pack label' },
    }),
  );
  expect(await screen.findByText("Thanks, we'll check it")).toBeTruthy();
});
