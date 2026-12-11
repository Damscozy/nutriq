import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { usePreferencesStore } from '@/stores/preferences-store';
import { darkTheme, lightTheme, type Theme } from './tokens';

export const ThemeContext = createContext<Theme>(lightTheme);

export function resolveScheme(
  preference: 'system' | 'light' | 'dark',
  system: string | null | undefined,
): 'light' | 'dark' {
  if (preference === 'light' || preference === 'dark') return preference;
  return system === 'dark' ? 'dark' : 'light';
}

/** Follows the OS colour scheme unless the user picked an override (persisted in the preferences store). */
export function AppThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const preference = usePreferencesStore((s) => s.theme);
  const scheme = resolveScheme(preference, system);
  const theme = useMemo(() => (scheme === 'dark' ? darkTheme : lightTheme), [scheme]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}
