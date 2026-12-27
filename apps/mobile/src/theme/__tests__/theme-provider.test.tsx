import { act, render, screen } from '@testing-library/react-native';

import { Text } from '@/components/ui/Text';
import { usePreferencesStore } from '@/stores/preferences-store';
import { AppThemeProvider, darkColors, lightColors, resolveScheme } from '@/theme';

describe('theme switching', () => {
  it('resolves the user preference over the device scheme', () => {
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', null)).toBe('light');
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
  });

  it('starts light, also for phones that saved the old default', () => {
    expect(usePreferencesStore.getInitialState().theme).toBe('light');
    const migrate = usePreferencesStore.persist.getOptions().migrate!;
    expect(migrate({ theme: 'system', appLock: true }, 0)).toEqual({ theme: 'light', appLock: true });
    expect(migrate({ theme: 'dark' }, 0)).toEqual({ theme: 'dark' });
  });

  it('re-renders components with the dark palette when the user switches', async () => {
    await act(async () => usePreferencesStore.getState().setTheme('light'));
    await render(
      <AppThemeProvider>
        <Text>Hello</Text>
      </AppThemeProvider>,
    );
    expect(screen.getByText('Hello')).toHaveStyle({ color: lightColors.text });
    await act(async () => usePreferencesStore.getState().setTheme('dark'));
    expect(screen.getByText('Hello')).toHaveStyle({ color: darkColors.text });
  });
});
