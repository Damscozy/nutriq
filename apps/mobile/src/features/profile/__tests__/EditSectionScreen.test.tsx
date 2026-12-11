/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { act, fireEvent, screen } from '@testing-library/react-native';

import { ApiError } from '@/services/api/errors';
import { queryKeys } from '@/services/query/client';
import { renderWithProviders } from '@/test-utils/render';
import type { Profile } from '@/types/api';
import { defaultSlots, emptyAnswers } from '@/features/onboarding/services/steps';

const mockParams: { section: string } = { section: 'allergies' };
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  router: { back: () => mockBack(), push: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/components/ui/States', () => {
  const { Text } = jest.requireActual('react-native');
  return { CardSkeleton: () => <Text>Loading</Text>, ErrorState: () => <Text>Error</Text> };
});
jest.mock('@/services/api/endpoints', () => ({
  profileApi: { get: jest.fn(), updateSection: jest.fn(), targets: jest.fn(), getPreferences: jest.fn() },
  foodsApi: { list: jest.fn() },
  assistantApi: { status: jest.fn() },
}));

import { profileApi } from '@/services/api/endpoints';
import { EditSectionScreen } from '../screens/EditSectionScreen';

const api = profileApi as unknown as { get: jest.Mock; updateSection: jest.Mock };

function profile(over: Partial<Profile> = {}): Profile {
  const a = emptyAnswers('Ada Obi', 'Africa/Lagos');
  return {
    ...a.personal,
    ...a.measurements,
    ...a.goals,
    ...a.activity,
    ...a.preferences,
    ...a.restrictions,
    ...a.allergies,
    ...a.budget,
    meal_frequency: 3,
    meal_slots: defaultSlots(3),
    meal_preferences: {},
    wake_time: null,
    sleep_time: null,
    timezone: 'Africa/Lagos',
    theme: 'system',
    hydration_target_ml: null,
    volume_unit: 'ml',
    date_format: null,
    first_name: 'Ada',
    onboarding_completed_at: '2026-12-11T00:00:00Z',
    updated_at: '',
    ...over,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  Object.values(api).forEach((m) => m.mockReset());
});

async function renderSection(section: string, p: Profile) {
  mockParams.section = section;
  api.get.mockResolvedValue(p);
  const r = await renderWithProviders(<EditSectionScreen />);
  r.client.setQueryData(queryKeys.profile, p);
  return r;
}

const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getByRole('button', { name })));

describe('profile section editing', () => {
  it('adds an allergy with severity and saves it as a structured record', async () => {
    const p = profile({ allergy_status: 'none_known' });
    api.updateSection.mockResolvedValue({ profile: { ...p, allergy_status: 'has_allergies' }, plans_flagged: [], changed_sections: ['allergies'] });
    await renderSection('allergies', p);
    await act(async () => fireEvent.press(await screen.findByRole('radio', { name: 'Yes, I have food allergies' })));
    expect(screen.getByText('About cross-contamination')).toBeOnTheScreen();
    await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Groundnut / peanut' })));
    await act(async () => fireEvent.press(screen.getAllByRole('checkbox', { name: 'Severe' })[0]!));
    await press('Save changes');
    expect(api.updateSection).toHaveBeenCalledWith('allergies', {
      allergy_status: 'has_allergies',
      allergies: [{ allergen: 'peanut', custom_name: null, severity: 'severe', notes: null }],
    });
    expect(mockBack).toHaveBeenCalled();
  });

  it('tells the user when a change flags their active plan', async () => {
    const p = profile({ allergy_status: 'none_known' });
    api.updateSection.mockResolvedValue({ profile: p, plans_flagged: ['plan-1'], changed_sections: ['restrictions'] });
    await renderSection('restrictions', p);
    await act(async () => fireEvent.press(await screen.findByRole('checkbox', { name: /^Vegetarian/ })));
    await press('Save changes');
    expect(await screen.findByText('Saved. Your plan needs a check')).toBeOnTheScreen();
    expect(api.updateSection).toHaveBeenCalledWith('restrictions', { dietary_restrictions: [{ restriction: 'vegetarian', details: null }] });
  });

  it('validates before saving and shows server errors', async () => {
    const p = profile({ height_cm: 170 });
    await renderSection('measurements', p);
    await act(async () => fireEvent.changeText(await screen.findByLabelText('Height'), '400'));
    await press('Save changes');
    expect(screen.getByText(/Enter a height between 50 and 272 cm/)).toBeOnTheScreen();
    expect(api.updateSection).not.toHaveBeenCalled();

    api.updateSection.mockRejectedValueOnce(new ApiError({ code: 'VALIDATION_FAILED', status: 422, message: 'Check the form', details: { weight_kg: 'must be between 20 and 400 kg' } }));
    await act(async () => fireEvent.changeText(screen.getByLabelText('Height'), '180'));
    await press('Save changes');
    expect(await screen.findByText('Must be between 20 and 400 kg')).toBeOnTheScreen();
  });

  it('shows weights in the user’s unit and saves kilograms', async () => {
    const p = profile({ weight_unit: 'lb', weight_kg: 70 });
    api.updateSection.mockResolvedValue({ profile: p, plans_flagged: [], changed_sections: ['measurements'] });
    await renderSection('measurements', p);
    expect((await screen.findByLabelText('Current weight')).props.value).toBe('154.3');
    await act(async () => fireEvent.changeText(screen.getByLabelText('Current weight'), '165'));
    await press('Save changes');
    expect(api.updateSection).toHaveBeenCalledWith('measurements', expect.objectContaining({ weight_kg: 74.8 }));
  });
});
