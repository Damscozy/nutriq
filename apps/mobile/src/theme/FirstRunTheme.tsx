import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';

import { ThemeContext } from './ThemeProvider';
import { lightTheme } from './tokens';

/** Welcome, sign-in and onboarding are bright colour pages, so they use the light theme in dark mode too. */
export function FirstRunTheme({ children }: { children: ReactNode }) {
  return (
    <ThemeContext.Provider value={lightTheme}>
      <StatusBar style="dark" />
      {children}
    </ThemeContext.Provider>
  );
}
