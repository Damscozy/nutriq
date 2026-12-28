import { fireEvent, render, screen } from '@testing-library/react-native';

import { AppThemeProvider } from '@/theme';
import { BudgetSection } from '../presentation/components/sections/BudgetSection';
import { FoodPreferencesSection } from '../presentation/components/sections/FoodPreferencesSection';
import { MealRoutineSection } from '../presentation/components/sections/MealRoutineSection';

const wrap = (ui: React.ReactElement) => render(<AppThemeProvider>{ui}</AppThemeProvider>);

describe('onboarding sections', () => {
  it('BudgetSection renders disabled and enabled states', async () => {
    const onChange = jest.fn();
    await wrap(
      <>
        <BudgetSection
          value={{ budget_period: null, budget_min_amount: null, budget_amount: null, currency: 'NGN' }}
          onChange={onChange}
          errors={{}}
        />
        <BudgetSection
          value={{ budget_period: 'daily', budget_min_amount: 3000, budget_amount: 5000, currency: 'NGN' }}
          onChange={onChange}
          errors={{}}
        />
      </>,
    );

    expect(await screen.findByText('No problem. You can add a budget later from your profile.')).toBeTruthy();
    expect(screen.getByText('Budget period')).toBeTruthy();
    expect(screen.getByText('Currency')).toBeTruthy();
    await fireEvent.press(screen.getByText('USD'));
    expect(onChange).toHaveBeenCalled();
  });

  it('FoodPreferencesSection updates categories and notes', async () => {
    const onChange = jest.fn();
    await wrap(
      <FoodPreferencesSection
        value={{ food_categories: ['nigerian'], cuisines: [], food_preference_notes: 'Love jollof' }}
        onChange={onChange}
        errors={{}}
      />,
    );

    expect(await screen.findByText('What do you enjoy eating?')).toBeTruthy();
    await fireEvent.changeText(screen.getByDisplayValue('Love jollof'), 'No okra');
    expect(onChange).toHaveBeenCalledWith({ food_preference_notes: 'No okra' });
  });

  it('MealRoutineSection renders frequency, slots, preferences, and wake/sleep', async () => {
    const onChange = jest.fn();
    await wrap(
      <MealRoutineSection
        value={{
          meal_frequency: 3,
          meal_slots: [
            { slot: 'breakfast', label: 'Breakfast', time: '07:30', enabled: true },
            { slot: 'custom', label: 'Pre-workout', time: '16:00', enabled: true },
          ],
          meal_preferences: { breakfast: 'light', lunch: 'light', dinner: 'light', snacks: 'one' },
          wake_time: '06:30',
          sleep_time: '22:30',
          timezone: 'Africa/Lagos',
        }}
        onChange={onChange}
        errors={{}}
      />,
    );

    expect(await screen.findByText('How many meals a day?')).toBeTruthy();
    await fireEvent.press(screen.getByText('4 meals'));
    await fireEvent.press(screen.getByRole('button', { name: 'Add a custom meal' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Remove' }));
    expect(onChange).toHaveBeenCalled();
  });
});
