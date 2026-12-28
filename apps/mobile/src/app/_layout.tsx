import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter';
import { BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useMemo } from 'react';

import { AppLock } from '@/features/auth/presentation/components/AppLock';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { ToastHost } from '@/components/ui/Toast';
import { AuthLoading } from '@/features/auth/presentation/components/AuthLoading';
import { AppProviders } from '@/features/startup/presentation/AppProviders';
import { useAppStartup } from '@/features/startup/presentation/viewmodels/useAppStartup';
import { useRootViewModel } from '@/features/startup/presentation/viewmodels/useRootViewModel';
import { SubscriptionLifecycle } from '@/features/subscriptions/presentation/components/SubscriptionLifecycle';
import { fontFamilies, useTheme } from '@/theme';

void SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const theme = useTheme();
  const { route, loading } = useRootViewModel().state;
  const navTheme = useMemo(() => {
    const base = theme.scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: { ...base.colors, primary: theme.colors.primary, background: theme.colors.background, card: theme.colors.surface, text: theme.colors.text, border: theme.colors.border },
    };
  }, [theme]);

  // Checking the stored session (SecureStore, then /me): show a branded loading state rather than a blank screen.
  if (loading) return <AuthLoading />;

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
            <Stack.Screen name="hydration" options={backOnly} />
            <Stack.Screen name="foods/index" />
            <Stack.Screen name="foods/search" />
            <Stack.Screen name="foods/favourites" />
            <Stack.Screen name="foods/category/[slug]" />
            <Stack.Screen name="foods/[id]" />
            <Stack.Screen name="settings/reminders" options={backOnly} />
            <Stack.Screen name="settings/region" options={backOnly} />
            <Stack.Screen name="settings/app-icon" options={backOnly} />
            <Stack.Screen name="settings/change-password" />
            <Stack.Screen name="feedback/index" options={backOnly} />
            <Stack.Screen name="feedback/food/[id]" options={backOnly} />
            <Stack.Screen name="recommendations/index" options={backOnly} />
            <Stack.Screen name="recommendations/preferences" options={backOnly} />
            <Stack.Screen name="household/index" options={backOnly} />
            <Stack.Screen name="household/food/[id]" options={backOnly} />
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

/** The page names itself, so its header only holds the back button. */
const backOnly = { headerShown: true, title: '' };

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold });
  useAppStartup();

  if (!fontsLoaded) return null;

  return (
    <AppProviders>
      <RootNavigator />
    </AppProviders>
  );
}
