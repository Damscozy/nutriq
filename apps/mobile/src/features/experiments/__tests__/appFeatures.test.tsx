/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { act, renderHook, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test-utils/render';

let mockFlags: Record<string, boolean> | undefined;
jest.mock('@/features/experiments/presentation/queries', () => {
  const { featureOn } = jest.requireActual('@/features/experiments/domain/usecases/experiments');
  return { useAppFeature: (f: string) => featureOn(mockFlags && { flags: mockFlags, experiments: {} }, f) };
});
jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() } }));
jest.mock('@/features/reminders/presentation/viewmodels/useReminderSync', () => ({ useReminderSync: jest.fn() }));
jest.mock('@/features/seasons/presentation/viewmodels/useSeason', () => ({ useSeasonEnd: jest.fn() }));
jest.mock('@/features/subscriptions/presentation/viewmodels/useAutoPaywall', () => ({ useAutoPaywall: jest.fn() }));
jest.mock('@/features/widget/presentation/viewmodels/useWidgetSync', () => ({ useWidgetSync: jest.fn() }));
jest.mock('@/features/plans/presentation/queries', () => ({ useDashboard: () => ({ isPending: true }), useMealAction: () => jest.fn() }));
jest.mock('@/features/profile/presentation/viewmodels/useProfileSectionsViewModel', () => {
  const { useAppFeature } = jest.requireMock('@/features/experiments/presentation/queries');
  return {
    useProfileSectionsViewModel: () => ({
      state: { showSuggestions: useAppFeature('recommendations'), showHousehold: useAppFeature('households') },
      actions: { edit: () => jest.fn(), openRecommendations: jest.fn(), openHousehold: jest.fn() },
    }),
  };
});

import { useHomeViewModel } from '@/features/home/presentation/viewmodels/useHomeViewModel';
import { ProfileSections } from '@/features/profile/presentation/components/ProfileSections';
import { useTabsViewModel } from '@/features/startup/presentation/viewmodels/useTabsViewModel';

const OFF = { 'feature.assistant': false, 'feature.recommendations': false, 'feature.households': false };

it.each([
  ['before the server answers', undefined, true],
  ['when an older server does not know the switches', {}, true],
  ['when they are switched off', OFF, false],
])('shows released features %s: %s', async (_name, flags, shown) => {
  mockFlags = flags;
  const tabs = await renderHook(() => useTabsViewModel());
  expect([tabs.result.current.state.hidden('assistant'), tabs.result.current.state.hidden('plan')]).toEqual([!shown, false]);
  const home = await renderHook(() => useHomeViewModel());
  expect([home.result.current.state.showAssistant, home.result.current.state.showSuggestions]).toEqual([shown, shown]);
  await act(async () => tabs.unmount());

  await renderWithProviders(<ProfileSections profile={{} as never} />);
  expect(!!screen.queryByText('Food suggestions')).toBe(shown);
  expect(!!screen.queryByText('Household')).toBe(shown);
  expect(screen.getByText('Budget')).toBeTruthy();
});
