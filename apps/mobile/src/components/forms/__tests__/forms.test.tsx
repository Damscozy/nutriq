import { fireEvent, render, screen } from '@testing-library/react-native';
import { useForm } from 'react-hook-form';

import { AppThemeProvider } from '@/theme';
import { FormField } from '../FormField';
import { ChoiceChips, ErrorText, FieldGroup, MultiChips, NumberField, parseNumber } from '../fields';

const wrap = (ui: React.ReactElement) => render(<AppThemeProvider>{ui}</AppThemeProvider>);

function TestForm({ onBlurExtra }: { onBlurExtra: () => void }) {
  const { control } = useForm({ defaultValues: { name: 'Ada' } });
  return <FormField icon="pencil" control={control} name="name" label="Full name" onBlur={onBlurExtra} />;
}

describe('form components', () => {
  it('FormField binds value, change, and blur', async () => {
    const onBlurExtra = jest.fn();
    await wrap(<TestForm onBlurExtra={onBlurExtra} />);

    const input = await screen.findByDisplayValue('Ada');
    await fireEvent.changeText(input, 'Tunde');
    await fireEvent(input, 'blur');
    expect(await screen.findByDisplayValue('Tunde')).toBeTruthy();
    expect(onBlurExtra).toHaveBeenCalled();
  });

  it('FieldGroup, ErrorText, ChoiceChips, MultiChips, and NumberField work', async () => {
    const onChoice = jest.fn();
    const onMulti = jest.fn();
    const onNumber = jest.fn();

    await wrap(
      <FieldGroup title="Goals" hint="Pick one or more" error="Required">
        <ChoiceChips
          options={[
            { value: 'lose', label: 'Lose weight' },
            { value: 'gain', label: 'Gain muscle' },
          ]}
          value="lose"
          onChange={onChoice}
          clearable
        />
        <MultiChips
          options={[
            { value: 'a', label: 'Alpha' },
            { value: 'b', label: 'Beta' },
          ]}
          value={['a']}
          onChange={onMulti}
        />
        <NumberField icon="scale" label="Weight" value={72.5} onValue={onNumber} />
        <ErrorText />
      </FieldGroup>,
    );

    expect(await screen.findByText('Required')).toBeTruthy();
    await fireEvent.press(screen.getByText('Lose weight'));
    expect(onChoice).toHaveBeenCalledWith(null);
    await fireEvent.press(screen.getByText('Gain muscle'));
    expect(onChoice).toHaveBeenCalledWith('gain');

    await fireEvent.press(screen.getByText('Alpha'));
    expect(onMulti).toHaveBeenCalledWith([]);
    await fireEvent.press(screen.getByText('Beta'));
    expect(onMulti).toHaveBeenCalledWith(['a', 'b']);

    fireEvent.changeText(screen.getByDisplayValue('72.5'), '75,2kg');
    expect(onNumber).toHaveBeenCalledWith(75.2);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('12,5')).toBe(12.5);
  });
});
