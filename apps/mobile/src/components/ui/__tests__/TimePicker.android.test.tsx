import { act, fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test-utils/render';

import { TimePicker } from '../TimePicker.android';

let mockClock: { initialDate: string; variant: string; onDateSelected: (d: Date) => void };
jest.mock('@expo/ui/jetpack-compose', () => ({
  Host: ({ children }: { children: unknown }) => children,
  DateTimePicker: (props: never) => {
    mockClock = props;
    return null;
  },
}));

it('shows the clock in the sheet and saves only when asked', async () => {
  const onPick = jest.fn();
  const eight = new Date(2026, 0, 1, 8, 0);
  await renderWithProviders(<TimePicker title="Breakfast" value={eight} onPick={onPick} onClose={jest.fn()} />);
  expect(screen.getByText('Breakfast')).toBeTruthy();
  expect(mockClock.initialDate).toBe(eight.toISOString());

  const later = new Date(2026, 0, 1, 9, 15);
  await act(async () => mockClock.onDateSelected(later));
  await fireEvent.press(screen.getByText('Type it'));
  expect(mockClock.variant).toBe('input');
  expect(onPick).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Set time'));
  expect(onPick).toHaveBeenCalledWith(later);
});
