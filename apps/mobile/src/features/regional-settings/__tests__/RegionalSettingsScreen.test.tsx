/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test-utils/render';
import type { Profile, Region } from '@/types/api';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
jest.mock('@/components/ui/States', () => {
  const { Text } = jest.requireActual('react-native');
  return { CardSkeleton: () => <Text>Loading</Text>, ErrorState: () => <Text>Error</Text> };
});
jest.mock('@/services/api/endpoints', () => ({
  profileApi: { get: jest.fn(), updateSection: jest.fn(), patch: jest.fn() },
  regionsApi: { list: jest.fn() },
}));

import { profileApi, regionsApi } from '@/services/api/endpoints';
import { RegionalSettingsScreen } from '../presentation/screens/RegionalSettingsScreen';

const api = profileApi as unknown as { get: jest.Mock; updateSection: jest.Mock; patch: jest.Mock };
const regions = regionsApi as unknown as { list: jest.Mock };

function region(code: string, name: string, over: Partial<Region> = {}): Region {
  return {
    country_code: code, name, default_currency: 'NGN', default_language: 'en-NG', supported_languages: ['en-NG'],
    default_timezone: 'Africa/Lagos', measurement_system: 'metric', date_format: 'DD/MM/YYYY', first_day_of_week: 1,
    status: 'active', food_coverage: 'curated', sort_order: 10, updated_at: '', ...over,
  };
}
const ng = region('NG', 'Nigeria');
const gh = region('GH', 'Ghana', { default_currency: 'GHS', default_language: 'en-GH', status: 'beta', food_coverage: 'none' });

const profile = {
  country_code: 'NG', currency: 'NGN', language: 'en-NG', weight_unit: 'kg', height_unit: 'cm', volume_unit: 'ml',
  date_format: null, budget_amount: 4000,
} as unknown as Profile;

beforeEach(() => {
  jest.clearAllMocks();
  api.get.mockResolvedValue(profile);
  regions.list.mockResolvedValue({ regions: [ng, gh], currencies: [] });
  api.updateSection.mockImplementation(async () => ({ profile, plans_flagged: [], changed_sections: [] }));
  api.patch.mockResolvedValue({ profile, plans_flagged: [], changed_sections: [] });
});

it('shows beta coverage and switches country with the regional defaults', async () => {
  await renderWithProviders(<RegionalSettingsScreen />);
  expect(await screen.findByText('Ghana')).toBeTruthy();
  expect(screen.getByLabelText(/Ghana\. Beta: local foods/)).toBeTruthy();

  await fireEvent.press(screen.getByText('Ghana'));
  expect(await screen.findByText('Switch to Ghana?')).toBeTruthy();
  expect(screen.getByText('Currency: GHS')).toBeTruthy();
  expect(screen.getByText(/budget amount is not converted/)).toBeTruthy();

  await fireEvent.press(screen.getByText('Switch and use these'));
  expect(api.updateSection).toHaveBeenCalledWith('personal', { country_code: 'GH', region: null, language: 'en-GH' });
  expect(api.updateSection).toHaveBeenCalledWith('budget', { currency: 'GHS' });
});

it('can change only the country', async () => {
  await renderWithProviders(<RegionalSettingsScreen />);
  await fireEvent.press(await screen.findByText('Ghana'));
  await fireEvent.press(screen.getByText('Only change country'));
  expect(api.updateSection).toHaveBeenCalledTimes(1);
  expect(api.updateSection).toHaveBeenCalledWith('personal', { country_code: 'GH', region: null });
});

it('saves water unit and date format', async () => {
  await renderWithProviders(<RegionalSettingsScreen />);
  await fireEvent.press(await screen.findByText('Fluid ounces (fl oz)'));
  expect(api.patch).toHaveBeenCalledWith({ volume_unit: 'fl_oz' });
  await fireEvent.press(screen.getByText('MM/DD/YYYY'));
  expect(api.patch).toHaveBeenCalledWith({ date_format: 'MM/DD/YYYY' });
  expect(screen.getByText('Example: 31/12/2026')).toBeTruthy();
});
