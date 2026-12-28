/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test-utils/render';

const mockGenerate = jest.fn();
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() } }));
jest.mock('@/features/assistant/presentation/queries', () => ({ useAssistantStatus: () => ({ data: { configured: false } }) }));
jest.mock('@/features/subscriptions/presentation/queries', () => ({ useSubscription: () => ({ status: null, hasEntitlement: () => false }) }));
jest.mock('@/features/subscriptions/presentation/components/UpgradePrompt', () => ({ UpgradePrompt: () => null }));
jest.mock('../presentation/queries', () => ({ useGeneratePlan: () => ({ mutate: mockGenerate, isPending: false, error: null }) }));

import { router } from 'expo-router';

import { GeneratePlanScreen } from '../presentation/screens/GeneratePlanScreen';

it('asks one thing per step, keeps answers on the way back, and needs the consent to generate', async () => {
  await renderWithProviders(<GeneratePlanScreen />);
  await fireEvent.press(screen.getByText('One day'));
  await fireEvent.press(screen.getByText('Continue'));
  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(router.back).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Continue'));
  await fireEvent.press(screen.getByText('Continue'));

  await fireEvent.press(screen.getByRole('button', { name: 'Generate plan for review' }));
  expect(mockGenerate).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('I understand this is general guidance'));
  await fireEvent.press(screen.getByRole('button', { name: 'Generate plan for review' }));
  expect(mockGenerate).toHaveBeenCalledWith(expect.objectContaining({ period: 'daily', useAI: false }), expect.anything());
});
