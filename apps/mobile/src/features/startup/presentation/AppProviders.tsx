import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { queryClient, queryPersister } from '@/services/query/client';
import { AppThemeProvider } from '@/theme';

/** Change `buster` whenever the shape of cached data changes: an app update then starts with an empty cache. */
const persistOptions = { persister: queryPersister, maxAge: 7 * 24 * 60 * 60 * 1000, buster: 'v2' };

/** Everything the screens need around them: gestures, safe areas, cached server data and the theme. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
          <AppThemeProvider>{children}</AppThemeProvider>
        </PersistQueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
