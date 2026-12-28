import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { AppThemeProvider } from '@/theme';
import { ListRow, ListSection } from '../List';
import { ProgressBar, StepProgress } from '../ProgressBar';
import { Stat } from '../Stat';
import { StatTiles } from '../StatTiles';
import { CardSkeleton, EmptyState, ErrorState, Skeleton } from '../States';
import { ToggleRow } from '../ToggleRow';

const wrap = (ui: React.ReactElement) => render(<AppThemeProvider>{ui}</AppThemeProvider>);

describe('ListSection & ListRow', () => {
  it('renders rows with dividers, actions, toggles, icons, and children', async () => {
    const onPress = jest.fn();
    const onToggle = jest.fn();
    await wrap(
      <ListSection title="Account">
        <ListRow title="Profile" subtitle="Edit details" icon="plate" field="leaf" onPress={onPress} />
        <ListRow title="Check" action="Verify" tone="warning" onPress={onPress} />
        <ListRow title="Notifications" subtitle="Daily" toggle={{ value: true, onChange: onToggle }} />
        <ListRow title="Danger" tone="error" full disabled>
          <Text>Extra child</Text>
        </ListRow>
      </ListSection>,
    );

    expect(screen.getByText('Account')).toBeTruthy();
    expect(screen.getByText('Extra child')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Profile' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Check, Verify' }));
    expect(onPress).toHaveBeenCalledTimes(2);
  });
});

describe('ProgressBar & StepProgress', () => {
  it('clamps progress values and renders StepProgress', async () => {
    await wrap(
      <>
        <ProgressBar value={1.5} label="Over" />
        <ProgressBar value={Number.NaN} label="Invalid" color="#000" />
        <StepProgress step={2} total={5} />
      </>,
    );

    expect(screen.getByLabelText('Over').props.accessibilityValue.now).toBe(100);
    expect(screen.getByLabelText('Invalid').props.accessibilityValue.now).toBe(0);
    expect(screen.getByLabelText('Step 2 of 5').props.accessibilityValue.now).toBe(40);
  });
});

describe('Stat & StatTiles', () => {
  it('renders Stat with and without hint', async () => {
    await wrap(
      <>
        <Stat label="Calories" value="1,850" hint="kcal left" />
        <Stat label="Water" value="2.0 L" />
      </>,
    );
    expect(screen.getByText('Calories')).toBeTruthy();
    expect(screen.getByText('1,850')).toBeTruthy();
    expect(screen.getByText('kcal left')).toBeTruthy();
    expect(screen.getByText('Water')).toBeTruthy();
  });

  it('renders static and interactive StatTiles', async () => {
    const onTilePress = jest.fn();
    await wrap(
      <StatTiles
        tiles={[
          { icon: 'plate', label: 'Meals', color: '#DFF3E9', onPress: onTilePress, hint: 'Open meals' },
          { icon: 'water', label: 'Hydration', color: '#E0F2FE' },
        ]}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Meals' }));
    expect(onTilePress).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Hydration')).toBeTruthy();
  });
});

describe('States', () => {
  it('renders EmptyState, ErrorState, Skeleton, and CardSkeleton', async () => {
    const onAction = jest.fn();
    const onRetry = jest.fn();
    await wrap(
      <>
        <EmptyState title="No meals" message="Add your first meal" actionLabel="Add meal" onAction={onAction} />
        <EmptyState title="Plain empty" message="Nothing here" />
        <ErrorState error={new Error('Network down')} onRetry={onRetry} />
        <ErrorState error={new Error('Fatal')} />
        <Skeleton />
        <CardSkeleton />
      </>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Add meal' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Loading')).toBeTruthy();
  });

  it('renders ToggleRow with and without hint', async () => {
    const onChange = jest.fn();
    await wrap(
      <>
        <ToggleRow label="Dark mode" value={false} onChange={onChange} hint="Use dark theme" />
        <ToggleRow label="Sounds" value onChange={onChange} />
      </>,
    );
    expect(screen.getByText('Dark mode')).toBeTruthy();
    expect(screen.getByText('Use dark theme')).toBeTruthy();
    expect(screen.getByText('Sounds')).toBeTruthy();
  });
});
