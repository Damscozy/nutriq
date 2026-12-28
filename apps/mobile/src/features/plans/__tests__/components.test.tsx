import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test-utils/render';
import type { Meal } from '@/types/api';

import { DayStrip, MacroSplit, MealCard } from '../presentation/components';

const meal: Meal = {
  id: 'm1',
  plan_id: 'p1',
  date: '2026-12-12',
  slot: 'lunch',
  custom_label: null,
  scheduled_time: '13:00',
  name: 'Jollof rice with chicken',
  description: '',
  image_url: null,
  instructions: [],
  prep_minutes: null,
  items: [],
  totals: { calories: 640, protein_g: 32, carbs_g: 80, fat_g: 20 },
  estimated_cost: null,
  currency: 'NGN',
  status: 'planned',
  completed_at: null,
  review_status: 'accepted',
  recommendation_reason: null,
  is_favourite: false,
  updated_at: '2026-12-12T00:00:00Z',
};

it('meal card shows the slot, name and calories with an eaten action', async () => {
  const onComplete = jest.fn();
  await renderWithProviders(<MealCard meal={meal} onComplete={onComplete} />);
  expect(screen.getByText('Lunch')).toBeTruthy();
  expect(screen.getByText('Jollof rice with chicken')).toBeTruthy();
  expect(screen.getByText(/1:00 PM · 640 kcal/)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Mark as eaten'));
  expect(onComplete).toHaveBeenCalled();
});

it('day strip marks the selected day and fully eaten days', async () => {
  const onSelect = jest.fn();
  const days = [
    { date: '2026-12-11', weekday: 'Fri', day: '11' },
    { date: '2026-12-12', weekday: 'Sat', day: '12' },
  ];
  await renderWithProviders(<DayStrip days={days} selected="2026-12-12" onSelect={onSelect} doneDates={['2026-12-11']} />);
  expect(screen.getByRole('tab', { name: 'Sat 12' }).props.accessibilityState).toEqual({ selected: true });
  await fireEvent.press(screen.getByRole('tab', { name: 'Fri 11, all meals eaten' }));
  expect(onSelect).toHaveBeenCalledWith('2026-12-11');
});

it('macro split shows each share of energy', async () => {
  await renderWithProviders(<MacroSplit m={{ calories: 400, protein_g: 25, carbs_g: 50, fat_g: 10 }} />);
  // 100 + 200 + 90 = 390 kcal from macros
  expect(screen.getByLabelText('Carbs 51 percent of energy, 50 grams')).toBeTruthy();
  expect(screen.getByLabelText('Fat 23 percent of energy, 10 grams')).toBeTruthy();
});
