import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { messagesApi } from '@/services/api/endpoints';
import { renderWithProviders } from '@/test-utils/render';

import { createMessagePreferencesUseCases } from '../domain/usecases/preferences';
import { NewsCard } from '../presentation/components/NewsCard';

jest.mock('@/services/api/endpoints', () => ({ messagesApi: { preferences: jest.fn(), setPreferences: jest.fn() } }));
const mockPermission = jest.fn(async () => true);
jest.mock('@/features/reminders/di', () => ({ reminderUseCases: { requestPermission: () => mockPermission() } }));

const api = messagesApi as jest.Mocked<typeof messagesApi>;
const answer = { news_push: false, news_email: false, asked: false };

beforeEach(() => {
  jest.clearAllMocks();
  api.setPreferences.mockImplementation(async (p) => ({ ...p, asked: true }));
});

it('asks once, and asks the phone for permission only after a yes', async () => {
  api.preferences.mockResolvedValue(answer);
  await renderWithProviders(<NewsCard />);
  await fireEvent.press(await screen.findByText('Yes, please'));
  await waitFor(() => expect(screen.queryByText('Hear from NutriQ?')).toBeNull());
  expect(api.setPreferences).toHaveBeenCalledWith({ news_push: true, news_email: true });
  expect(mockPermission).toHaveBeenCalledTimes(1);
});

it('takes no for an answer', async () => {
  api.preferences.mockResolvedValue(answer);
  await renderWithProviders(<NewsCard />);
  await fireEvent.press(await screen.findByText('No, thanks'));
  await waitFor(() => expect(screen.queryByText('Hear from NutriQ?')).toBeNull());
  expect(api.setPreferences).toHaveBeenCalledWith({ news_push: false, news_email: false });
  expect(mockPermission).not.toHaveBeenCalled();
});

it('keeps the answer when the phone says no', async () => {
  const saved = { news_push: true, news_email: false, asked: true };
  const useCases = createMessagePreferencesUseCases({ get: jest.fn(), set: async () => saved }, async () => Promise.reject(new Error('denied')));
  await expect(useCases.set(saved)).resolves.toEqual(saved);
});
