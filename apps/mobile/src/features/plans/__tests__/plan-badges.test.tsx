import { fireEvent, render, screen } from '@testing-library/react-native';

import { AppThemeProvider } from '@/theme';
import { SourceBadge } from '../presentation/components/SourceBadge';
import { ValidationPanel } from '../presentation/components/ValidationPanel';

const wrap = (ui: React.ReactElement) => render(<AppThemeProvider>{ui}</AppThemeProvider>);

describe('plan SourceBadge & ValidationPanel', () => {
  it('renders SourceBadge for ai and engine', async () => {
    await wrap(
      <>
        <SourceBadge source="ai" />
        <SourceBadge source="engine" />
      </>,
    );
    expect(await screen.findByText('AI-generated')).toBeTruthy();
    expect(screen.getByText('Rule-based planner')).toBeTruthy();
  });

  it('renders ValidationPanel states and triggers onValidate', async () => {
    const onValidate = jest.fn();
    await wrap(
      <>
        <ValidationPanel validation={null} onValidate={onValidate} />
        <ValidationPanel
          validation={{
            valid: true,
            issues: [],
          }}
        />
        <ValidationPanel
          validation={{
            valid: false,
            issues: [
              { code: 'LOW_CAL', severity: 'error', message: 'Too few calories', date: '2026-12-28' },
              { code: 'LOW_FIBER', severity: 'warning', message: 'Low fiber' },
            ],
          }}
          onValidate={onValidate}
        />
      </>,
    );

    expect(await screen.findByText('This plan has not been checked yet.')).toBeTruthy();
    expect(screen.getByText('Passed')).toBeTruthy();
    expect(screen.getByText('1 to fix')).toBeTruthy();
    expect(screen.getByText('• Too few calories (2026-12-28)')).toBeTruthy();
    expect(screen.getByText('⚠︎ Low fiber')).toBeTruthy();

    const buttons = screen.getAllByRole('button', { name: 'Check again' });
    await fireEvent.press(buttons[0]);
    expect(onValidate).toHaveBeenCalledTimes(1);
  });
});
