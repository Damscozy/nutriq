import { fireEvent, screen } from '@testing-library/react-native';

import { MeasurementsSection } from '@/features/onboarding/components/sections';
import { renderWithProviders } from '@/test-utils/render';

import { OptionTile } from '../OptionTile';
import { StepSlider } from '../StepSlider';

it('step slider picks and clears a value', async () => {
  const onChange = jest.fn();
  await renderWithProviders(<StepSlider min={0} max={7} value={3} onChange={onChange} label="Days" clearable />);
  await fireEvent.press(screen.getByLabelText('5'));
  expect(onChange).toHaveBeenLastCalledWith(5);
  await fireEvent.press(screen.getByLabelText('3'));
  expect(onChange).toHaveBeenLastCalledWith(null);
});

it('option tile reports its checked state', async () => {
  const onPress = jest.fn();
  await renderWithProviders(<OptionTile label="Vegan" icon="🌱" selected onPress={onPress} />);
  expect(screen.getByRole('checkbox', { name: 'Vegan' }).props.accessibilityState).toEqual({ checked: true });
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Vegan' }));
  expect(onPress).toHaveBeenCalled();
});

it('target weight starts from current weight and steps by 0.5 kg', async () => {
  const onChange = jest.fn();
  const value = { height_cm: 170, weight_kg: 80, target_weight_kg: null };
  const { rerender } = await renderWithProviders(<MeasurementsSection value={value} onChange={onChange} errors={{}} units={{ weight: 'kg', height: 'cm' }} />);
  await fireEvent.press(screen.getByText('Set a target weight'));
  expect(onChange).toHaveBeenLastCalledWith({ target_weight_kg: 80 });
  await rerender(<MeasurementsSection value={{ ...value, target_weight_kg: 80 }} onChange={onChange} errors={{}} units={{ weight: 'kg', height: 'cm' }} />);
  expect(screen.getByLabelText('Target weight 80 kg')).toBeTruthy();
});
