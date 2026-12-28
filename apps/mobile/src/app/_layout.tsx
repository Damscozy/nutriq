import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter';
import { BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppLock } from '@/features/auth/presentation/components/AppLock';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { ToastHost } from '@/components/ui/Toast';
import { AuthLoading } from '@/features/auth/presentation/components/AuthLoading';
import { startTokenRefresh } from '@/features/auth/data/datasources/token-refresh';
import { SubscriptionLifecycle } from '@/features/subscriptions/presentation/components/SubscriptionLifecycle';
import { startOutbox } from '@/services/outbox/outbox';
import { queryClient, queryPersister, startQueryEnvironment } from '@/services/query/client';
import { useAnalyticsSession } from '@/services/analytics/hooks';
import { useUpdateNotice } from '@/services/updates/ota';
import { usePreferencesStore } from '@/stores/preferences-store';
import { routeFor, useSessionStore } from '@/stores/session-store';
import { AppThemeProvider, fontFamilies, useTheme } from '@/theme';

void SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const theme = useTheme();
  const status = useSessionStore((s) => s.status);
  const user = useSessionStore((s) => s.user);
  const route = routeFor(status, user);
  useAnalyticsSession(route === 'app' || route === 'onboarding' || route === 'verify-email');
  useUpdateNotice();
  const navTheme = useMemo(() => {
    const base = theme.scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: { ...base.colors, primary: theme.colors.primary, background: theme.colors.background, card: theme.colors.surface, text: theme.colors.text, border: theme.colors.border },
    };
  }, [theme]);

  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  useEffect(() => (status === 'signedIn' ? startTokenRefresh() : undefined), [status]);

  // The app lock is a preference: showing the app before it is loaded would show it unlocked.
  const [prefsLoaded, setPrefsLoaded] = useState(() => usePreferencesStore.persist.hasHydrated());
  useEffect(() => usePreferencesStore.persist.onFinishHydration(() => setPrefsLoaded(true)), []);

  // Checking the stored session (SecureStore, then /me): show a branded loading state rather than a blank screen.
  if (route === 'restoring' || !prefsLoaded) return <AuthLoading />;

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      {route === 'app' ? <SubscriptionLifecycle /> : null}
      <AppLock>
        <Stack
          screenOptions={{
            headerShown: false,
            animation: 'slide_from_right',
            contentStyle: { backgroundColor: theme.colors.background },
            // Headers sit on the page, without a bar of their own.
            headerStyle: { backgroundColor: theme.colors.background },
            headerShadowVisible: false,
            headerTintColor: theme.colors.text,
            headerTitleStyle: { fontFamily: fontFamilies.heading },
          }}>
          {/* Unauthenticated */}
          <Stack.Protected guard={route === 'auth'}>
            <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
          </Stack.Protected>
          <Stack.Protected guard={route === 'verify-email'}>
            <Stack.Screen name="verify-email" options={{ animation: 'fade' }} />
          </Stack.Protected>
          {/* The dashboard is never shown before onboarding is complete. */}
          <Stack.Protected guard={route === 'onboarding'}>
            <Stack.Screen name="(onboarding)" options={{ animation: 'fade' }} />
          </Stack.Protected>
          <Stack.Protected guard={route === 'app'}>
            <Stack.Screen name="(tabs)" options={{ title: 'Back', animation: 'fade' }} />
            <Stack.Screen name="plan/generate" options={{ presentation: 'modal' }} />
            <Stack.Screen name="plan/[id]" />
            <Stack.Screen name="meal/[id]" />
            <Stack.Screen name="assistant/[id]" />
            <Stack.Screen name="hydration" />
            <Stack.Screen name="foods/index" />
            <Stack.Screen name="foods/search" />
            <Stack.Screen name="foods/favourites" />
            <Stack.Screen name="foods/category/[slug]" />
            <Stack.Screen name="foods/[id]" />
            <Stack.Screen name="settings/reminders" />
            <Stack.Screen name="settings/region" />
            <Stack.Screen name="settings/app-icon" />
            <Stack.Screen name="settings/change-password" />
            <Stack.Screen name="feedback/index" />
            <Stack.Screen name="feedback/food/[id]" />
            <Stack.Screen name="recommendations/index" />
            <Stack.Screen name="recommendations/preferences" />
            <Stack.Screen name="household/index" />
            <Stack.Screen name="household/food/[id]" />
            <Stack.Screen name="profile/[section]" />
            <Stack.Screen name="subscriptions/paywall" options={{ presentation: 'modal' }} />
            <Stack.Screen name="subscriptions/success" options={{ presentation: 'modal', gestureEnabled: false }} />
            <Stack.Screen name="subscriptions/manage" />
          </Stack.Protected>
        </Stack>
        <ConfirmSheet />
        <ToastHost />
      </AppLock>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold });
  const restore = useSessionStore((s) => s.restore);

  useEffect(() => {
    const stop = startQueryEnvironment();
    const stopOutbox = startOutbox(queryClient);
    void restore();
    return () => {
      stopOutbox();
      stop();
    };
  }, [restore]);

  if (!fontsLoaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={{ persister: queryPersister, maxAge: 7 * 24 * 60 * 60 * 1000, buster: 'v2' }}>
          <AppThemeProvider>
            <RootNavigator />
          </AppThemeProvider>
        </PersistQueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
