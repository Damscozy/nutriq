import { Stack } from 'expo-router';

import { FirstRunTheme, lightTheme } from '@/theme';

export default function OnboardingLayout() {
  return (
    <FirstRunTheme>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: lightTheme.colors.background } }} />
    </FirstRunTheme>
  );
}
