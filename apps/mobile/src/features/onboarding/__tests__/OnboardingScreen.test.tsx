/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { act, fireEvent, screen } from '@testing-library/react-native';

import { useSessionStore } from '@/features/auth/presentation/state/session-store';
import { ApiError } from '@/core/domain/errors';
import { useNetworkStore } from '@/stores/network-store';
import { renderWithProviders } from '@/test-utils/render';
import type { OnboardingState, Profile, User } from '@/types/api';
import { defaultSlots, emptyAnswers } from '../domain/usecases/steps';
import { useOnboardingStore } from '../presentation/state/onboarding-store';

jest.mock('@/components/ui/ProgressBar', () => ({ StepProgress: () => null, ProgressBar: () => null }));
jest.mock('@/services/api/endpoints', () => ({
  onboardingApi: { get: jest.fn(), saveStep: jest.fn(), complete: jest.fn() },
  authApi: { logout: jest.fn(async () => undefined) },
  accountApi: { me: jest.fn() },
}));

import { onboardingApi } from '@/services/api/endpoints';
import { OnboardingScreen } from '../presentation/screens/OnboardingScreen';

const api = onboardingApi as unknown as { get: jest.Mock; saveStep: jest.Mock; complete: jest.Mock };

const user: User = {
  id: 'u1',
  email: 'ada@example.com',
  email_verified: true,
  email_verified_at: null,
  full_name: 'Ada Obi',
  first_name: 'Ada',
  status: 'active',
  has_password: true,
  onboarding_completed: false,
  created_at: '',
};

function serverProfile(): Profile {
  const a = emptyAnswers('Ada Obi', 'UTC');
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
    timezone: 'UTC',
    theme: 'system',
    hydration_target_ml: null,
    volume_unit: 'ml',
    date_format: null,
    first_name: 'Ada',
    onboarding_completed_at: null,
    updated_at: '',
  };
}

const state = (over: Partial<OnboardingState> = {}): OnboardingState => ({
  current_step: 1,
  completed_steps: [],
  completed: false,
  data: {},
  profile: serverProfile(),
  updated_at: '',
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  Object.values(api).forEach((m) => m.mockReset());
  useOnboardingStore.getState().reset();
  useSessionStore.setState({ status: 'signedIn', user, unconfirmed: false });
  useNetworkStore.setState({ isConnected: true, isInternetReachable: true });
  api.saveStep.mockResolvedValue(state());
});

const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getByRole('button', { name })));
const heading = (name: string) => screen.findByRole('header', { name });

describe('onboarding', () => {
  it('saves each step and moves forward and back', async () => {
    api.get.mockResolvedValue(state());
    await renderWithProviders(<OnboardingScreen />);
    expect(await heading('A little about you')).toBeOnTheScreen();
    expect(screen.getByText('Step 1 of 9')).toBeOnTheScreen();
    expect(screen.getByLabelText('Full name').props.value).toBe('Ada Obi');
    await press('Continue');
    expect(api.saveStep).toHaveBeenCalledWith(1, expect.objectContaining({ full_name: 'Ada Obi', country_code: 'NG' }));
    expect(await heading('Your measurements')).toBeOnTheScreen();
    await press('Skip for now');
    expect(api.saveStep).toHaveBeenLastCalledWith(2, {});
    expect(await heading('What’s your goal?')).toBeOnTheScreen();
    await press('Back');
    expect(screen.getByRole('header', { name: 'Your measurements' })).toBeOnTheScreen();
  });

  it('blocks a step with missing required answers', async () => {
    api.get.mockResolvedValue(state({ current_step: 3, completed_steps: [1, 2] }));
    await renderWithProviders(<OnboardingScreen />);
    expect(await heading('What’s your goal?')).toBeOnTheScreen();
    await press('Continue');
    expect(screen.getByText('Choose your main goal')).toBeOnTheScreen();
    expect(api.saveStep).not.toHaveBeenCalled();
  });

  it('resumes at the step saved on the server', async () => {
    api.get.mockResolvedValue(state({ current_step: 6, completed_steps: [1, 2, 3, 4, 5] }));
    await renderWithProviders(<OnboardingScreen />);
    expect(await heading('Restrictions and allergies')).toBeOnTheScreen();
    expect(screen.getByText('Step 6 of 9')).toBeOnTheScreen();
  });

  it('keeps answers on the phone when the network fails and marks them unsynced', async () => {
    api.get.mockResolvedValue(state({ current_step: 3 }));
    api.saveStep.mockRejectedValueOnce(new ApiError({ code: 'NETWORK_ERROR', status: 0 }));
    await renderWithProviders(<OnboardingScreen />);
    await heading('What’s your goal?');
    await act(async () => useNetworkStore.setState({ isConnected: false, isInternetReachable: false }));
    await act(async () => fireEvent.press(screen.getByRole('radio', { name: /Maintain weight/ })));
    await press('Continue');
    expect(await screen.findByText(/saved on this phone and will sync/)).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'How active are you day to day?' })).toBeOnTheScreen();
    expect(useOnboardingStore.getState().unsynced).toEqual([3]);
    expect(useOnboardingStore.getState().answers?.goals.goal).toBe('maintain_weight');

    // Back online: the saved step is pushed automatically.
    await act(async () => useNetworkStore.setState({ isConnected: true, isInternetReachable: true }));
    await act(async () => undefined);
    expect(api.saveStep).toHaveBeenLastCalledWith(3, expect.objectContaining({ goal: 'maintain_weight' }));
    expect(useOnboardingStore.getState().unsynced).toEqual([]);
  });

  it('restores unsynced local answers instead of the server copy after a restart', async () => {
    const answers = emptyAnswers('Ada Obi', 'Africa/Lagos');
    answers.goals.goal = 'build_muscle';
    useOnboardingStore.setState({ userId: 'u1', step: 4, answers, completedSteps: [1, 2, 3], unsynced: [3] });
    useNetworkStore.setState({ isConnected: false, isInternetReachable: false });
    api.get.mockRejectedValue(new ApiError({ code: 'NETWORK_ERROR', status: 0 }));
    await renderWithProviders(<OnboardingScreen />);
    expect(await heading('How active are you day to day?')).toBeOnTheScreen();
    expect(useOnboardingStore.getState().answers?.goals.goal).toBe('build_muscle');
  });

  it('shows server field errors on the step', async () => {
    api.get.mockResolvedValue(state({ current_step: 2 }));
    api.saveStep.mockRejectedValueOnce(new ApiError({ code: 'VALIDATION_FAILED', status: 422, details: { weight_kg: 'must be between 20 and 400 kg' } }));
    await renderWithProviders(<OnboardingScreen />);
    await heading('Your measurements');
    await press('Continue');
    expect(await screen.findByText('Must be between 20 and 400 kg')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Your measurements' })).toBeOnTheScreen();
  });

  it('reviews answers, edits a section and completes the profile', async () => {
    const profile = serverProfile();
    profile.goal = 'maintain_weight';
    profile.activity_level = 'light';
    profile.allergy_status = 'none_known';
    api.get.mockResolvedValue(state({ current_step: 9, completed_steps: [1, 2, 3, 4, 5, 6, 7, 8], profile }));
    api.complete.mockResolvedValue({ user: { ...user, onboarding_completed: true }, profile, targets: { calories: 2100, protein_g: 110, carbs_g: 260, fat_g: 70, water_ml: 2500, method: 'mifflin', notes: [] } });
    await renderWithProviders(<OnboardingScreen />);
    expect(await heading('Check your profile')).toBeOnTheScreen();
    expect(screen.getByText('No known food allergies')).toBeOnTheScreen();
    await press('Edit Goals');
    expect(screen.getByRole('header', { name: 'What’s your goal?' })).toBeOnTheScreen();
    await press('Save and review');
    expect(await heading('Check your profile')).toBeOnTheScreen();
    await press('Complete My Profile');
    expect(api.complete).toHaveBeenCalled();
    // The plan summary shows before the app opens.
    expect(await screen.findByText('Your goal: Maintain weight')).toBeOnTheScreen();
    expect(screen.getByText('2100')).toBeOnTheScreen();
    expect(screen.getByText('110 g')).toBeOnTheScreen();
    expect(useSessionStore.getState().user?.onboarding_completed).not.toBe(true);
    await press('Go to dashboard');
    expect(useSessionStore.getState().user?.onboarding_completed).toBe(true);
    expect(useOnboardingStore.getState().welcomePending).toBe(true);
  });
});
