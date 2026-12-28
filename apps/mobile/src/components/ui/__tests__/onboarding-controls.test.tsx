import { fireEvent, screen } from '@testing-library/react-native';

import { MeasurementsSection } from '@/features/onboarding/presentation/components/sections';
import { renderWithProviders } from '@/test-utils/render';

import { Dial } from '../Dial';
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
  await fireEvent.press(screen.getByLabelText('Increase target weight'));
  expect(onChange).toHaveBeenLastCalledWith({ target_weight_kg: 80 });
  await rerender(<MeasurementsSection value={{ ...value, target_weight_kg: 80 }} onChange={onChange} errors={{}} units={{ weight: 'kg', height: 'cm' }} />);
  expect(screen.getByLabelText('Target weight 80 kg')).toBeTruthy();
});

it('dial reports the number under the line, and only while it is dragged', async () => {
  const onChange = jest.fn();
  const { container } = await renderWithProviders(<Dial label="Height" unit="cm" value={null} start={165} min={50} max={272} step={1} onChange={onChange} />);
  expect(screen.getByLabelText('Height not set')).toBeTruthy();
  const area = container.queryAll((n) => typeof n.props.onLayout === 'function')[0]!;
  await fireEvent(area, 'layout', { nativeEvent: { layout: { width: 300 } } });
  const ruler = container.queryAll((n) => n.type === 'RCTScrollView')[0]!;
  const scrollTo = (x: number) => fireEvent.scroll(ruler, { nativeEvent: { contentOffset: { x, y: 0 }, contentSize: { width: 2500, height: 48 }, layoutMeasurement: { width: 300, height: 48 } } });
  await scrollTo(0);
  expect(onChange).not.toHaveBeenCalled();
  await fireEvent(ruler, 'scrollBeginDrag');
  await scrollTo(1203);
  expect(onChange).toHaveBeenLastCalledWith(170);
  await scrollTo(99999);
  expect(onChange).toHaveBeenLastCalledWith(272);
});
