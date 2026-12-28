/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test-utils/render';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: 'food-1' }),
}));
jest.mock('@/components/ui/States', () => {
  const { Text } = jest.requireActual('react-native');
  return { CardSkeleton: () => <Text>Loading</Text>, ErrorState: () => <Text>Error</Text> };
});
jest.mock('@/services/api/endpoints', () => ({
  householdApi: {
    get: jest.fn(),
    create: jest.fn(),
    join: jest.fn(),
    updateMe: jest.fn(),
    leave: jest.fn(),
    remove: jest.fn(),
    invites: jest.fn(),
    invite: jest.fn(),
    revokeInvite: jest.fn(),
    setRole: jest.fn(),
    removeMember: jest.fn(),
    checkFood: jest.fn(),
  },
}));

import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { householdApi } from '@/services/api/endpoints';
import { ApiError } from '@/core/domain/errors';

import { HouseholdFoodCheckScreen } from '../presentation/screens/HouseholdFoodCheckScreen';
import { HouseholdScreen } from '../presentation/screens/HouseholdScreen';

const api = householdApi as unknown as Record<keyof typeof householdApi, jest.Mock>;

const me = {
  user_id: 'u1',
  display_name: 'Ada',
  role: 'owner',
  is_you: true,
  share_food_safety: false,
  food_safety: { allergy_status: 'has_allergies', allergies: [{ allergen: 'peanut', custom_name: null, severity: 'severe' }], dietary_restrictions: [] },
  joined_at: '2026-12-11T10:00:00Z',
};
const kid = { user_id: 'u2', display_name: 'Tolu', role: 'member', is_you: false, share_food_safety: false, food_safety: null, joined_at: '2026-12-11T11:00:00Z' };
const household = { id: 'h1', name: 'The Okafors', your_role: 'owner', members: [me, kid], created_at: '2026-12-11T10:00:00Z' };

beforeEach(() => {
  jest.clearAllMocks();
  api.invites.mockResolvedValue({ items: [] });
});

it('offers create and join when the user has no household', async () => {
  api.get.mockRejectedValueOnce(new ApiError({ code: 'NOT_FOUND', status: 404, message: 'You are not in a household.' }));
  api.get.mockResolvedValue({ ...household, members: [me] });
  api.create.mockResolvedValue({ ...household, members: [me] });
  await renderWithProviders(<HouseholdScreen />);
  await fireEvent.changeText(await screen.findByLabelText('Household name'), 'The Okafors');
  await fireEvent.press(screen.getByText('Create household'));
  expect(api.create).toHaveBeenCalledWith('The Okafors');
  expect(await screen.findByText('Ada (you) · Owner')).toBeTruthy();
});

it('shows members without health details unless they share, and toggles sharing', async () => {
  api.get.mockResolvedValue(household);
  api.updateMe.mockResolvedValue({ ...household, members: [{ ...me, share_food_safety: true }, kid] });
  await renderWithProviders(<HouseholdScreen />);
  expect(await screen.findByText('Tolu · Member')).toBeTruthy();
  expect(screen.getByText('Has not shared allergies or diet')).toBeTruthy();
  expect(screen.getByText('Allergies: Peanut (groundnut) (severe)')).toBeTruthy();
  await fireEvent(screen.getByLabelText('Share my allergies and diet'), 'valueChange', true);
  expect(api.updateMe).toHaveBeenCalledWith({ share_food_safety: true });
});

it('creates an invite and shows the code once', async () => {
  api.get.mockResolvedValue(household);
  api.invite.mockResolvedValue({ id: 'i1', role: 'adult', expires_at: '2026-12-18T10:00:00Z', created_at: '2026-12-11T10:00:00Z', code: 'ABCDE-FGHJK' });
  await renderWithProviders(<HouseholdScreen />);
  await fireEvent.press(await screen.findByText('Invite an adult'));
  expect(api.invite).toHaveBeenCalledWith('adult');
  expect(await screen.findByText('ABCDE-FGHJK')).toBeTruthy();
});

it('asks before removing a member', async () => {
  api.get.mockResolvedValue(household);
  api.removeMember.mockResolvedValue(undefined);
  await renderWithProviders(
    <>
      <HouseholdScreen />
      <ConfirmSheet />
    </>,
  );
  await fireEvent.press(await screen.findByText('Remove'));
  expect(api.removeMember).not.toHaveBeenCalled();
  expect(screen.getByText(/Tolu will leave the household/)).toBeTruthy();
  await fireEvent.press(screen.getByText('Remove from household'));
  expect(api.removeMember).toHaveBeenCalledWith('u2');
});

it('shows a household food check with conflicts and members who did not share', async () => {
  api.checkFood.mockResolvedValue({
    food_id: 'food-1',
    food_name: 'Groundnut soup',
    conflict: true,
    not_shared: 1,
    members: [
      { user_id: 'u1', display_name: 'Ada', is_you: true, shared: true, status: 'excluded', reasons: [{ code: 'CONTAINS_ALLERGEN', effect: 'exclude', message: 'Contains peanut.' }] },
      { user_id: 'u2', display_name: 'Tolu', is_you: false, shared: false, status: 'not_shared', reasons: [] },
    ],
  });
  await renderWithProviders(<HouseholdFoodCheckScreen />);
  expect(await screen.findByText('This food may not suit everyone. See who below.')).toBeTruthy();
  expect(screen.getByText('• Contains peanut.')).toBeTruthy();
  expect(screen.getByText(/1 person has not shared/)).toBeTruthy();
  expect(api.checkFood).toHaveBeenCalledWith('food-1', expect.anything());
});
