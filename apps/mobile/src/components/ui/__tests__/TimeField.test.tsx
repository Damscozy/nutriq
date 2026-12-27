import { act, fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test-utils/render';
import { clock12 } from '@/utils/format';

import { TimeField } from '../TimeField';

let mockPicker: { value: Date; onValueChange: (e: unknown, d: Date) => void } | undefined;
jest.mock('@expo/ui/community/datetime-picker', () => ({
  DateTimePicker: (props: never) => {
    mockPicker = props;
    return null;
  },
}));

it('shows stored times with AM and PM', () => {
  expect(['00:05', '09:00', '12:00', '13:30:00', '23:59'].map(clock12)).toEqual(['12:05 AM', '9:00 AM', '12:00 PM', '1:30 PM', '11:59 PM']);
});

it('opens the picker at the stored time and saves the choice as HH:MM', async () => {
  const onTime = jest.fn();
  await renderWithProviders(<TimeField label="Lunch" value="13:00" onTime={onTime} />);
  expect(screen.getByText('1:00 PM')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Lunch'));
  expect(mockPicker!.value.getHours()).toBe(13);
  await act(async () => mockPicker!.onValueChange(null, new Date(2026, 0, 1, 18, 5)));
  expect(onTime).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Set time'));
  expect(onTime).toHaveBeenCalledWith('18:05');
});
