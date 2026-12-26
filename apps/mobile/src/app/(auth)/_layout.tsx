import { Stack } from 'expo-router';

import { FirstRunTheme, lightTheme } from '@/theme';

export default function AuthLayout() {
  return (
    <FirstRunTheme>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: lightTheme.fields.yolk } }} />
    </FirstRunTheme>
  );
}
