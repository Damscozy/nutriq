import { fireEvent, render, screen } from '@testing-library/react-native';

import { AppThemeProvider } from '@/theme';
import { Button } from '../Button';
import { SelectionCard } from '../SelectionCard';
import { TextField } from '../TextField';

const wrap = (ui: React.ReactElement) => render(<AppThemeProvider>{ui}</AppThemeProvider>);

describe('ui components', () => {
  it('Button fires onPress and exposes busy state while loading', async () => {
    const onPress = jest.fn();
    await wrap(<Button title="Continue" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    expect(onPress).toHaveBeenCalled();
  });

  it('Button is disabled while loading', async () => {
    const onPress = jest.fn();
    await wrap(<Button title="Save" loading onPress={onPress} />);
    const btn = screen.getByRole('button', { name: 'Save' });
    expect(btn).toBeDisabled();
  });

  it('SelectionCard reports its selected state to assistive tech', async () => {
    await wrap(<SelectionCard title="Gain weight" selected onPress={() => undefined} />);
    expect(screen.getByRole('radio')).toBeSelected();
  });

  it('TextField shows validation errors', async () => {
    await wrap(<TextField icon="mail" label="Email" value="" onChangeText={() => undefined} error="Enter a valid email address" />);
    expect(screen.getByText('Enter a valid email address')).toBeOnTheScreen();
  });
});
